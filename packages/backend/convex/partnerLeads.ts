import { RETENTION_DAYS } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { notifyActiveRoles } from "./lib/notify";
import { tenantBySlug } from "./lib/tenant";
import { phMobile } from "./lib/dailyCounter";
import { spendBotPass } from "./lib/botPass";

/**
 * Requests for access (decided 2026-12-13): only tourists sign up themselves. A driver, boat operator, guide or
 * business fills in this public form; the admins see it under Access requests, call or message them back, and then
 * invite them by email or make their account. Anyone may send the form, so it is checked and capped.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** New requests a town takes in a day: a flood of fake ones cannot bury real ones for long. */
const MAX_NEW_PER_DAY = 100;
const PH_MOBILE = /^(\+639|09)\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const leadKind = v.union(v.literal("driver"), v.literal("boat"), v.literal("guide"), v.literal("resort"), v.literal("restaurant"), v.literal("rental"), v.literal("entertainment"), v.literal("other"));
const leadStatus = v.union(v.literal("new"), v.literal("contacted"), v.literal("invited"), v.literal("account_created"), v.literal("declined"), v.literal("spam"));
export const LEAD_LABEL = { driver: "Driver", boat: "Boat operator", guide: "Tour guide", resort: "Resort or stay", restaurant: "Restaurant", rental: "Vehicle rental", entertainment: "Band or entertainer", other: "Other business" } as const;

const text = (s: string | undefined) => s?.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ") ?? "";

export const submit = mutation({
  args: {
    tenantSlug: v.string(),
    kind: leadKind,
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    businessName: v.optional(v.string()),
    message: v.string(),
    /** Hidden field people never fill in; bots that fill in every field are dropped quietly. */
    website: v.optional(v.string()),
  },
  returns: v.object({ ok: v.literal(true), already: v.boolean() }),
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (args.website) return { ok: true as const, already: false };
    await spendBotPass(ctx, "request_access", args.phone);
    const name = text(args.name);
    const phone = phMobile(args.phone);
    const email = text(args.email).toLowerCase();
    const businessName = text(args.businessName);
    const message = args.message.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" ? c : " ")).trim();
    const problems: string[] = [];
    if (name.length < 2 || name.length > 80) problems.push("name");
    if (!PH_MOBILE.test(phone)) problems.push("phone");
    if (email && (email.length > 254 || !EMAIL.test(email))) problems.push("email");
    if (businessName.length > 120) problems.push("businessName");
    if (message.length > 1500) problems.push("message");
    if (problems.length > 0) throw new ConvexError({ code: "invalid_details", fields: problems });

    // One open request per phone: sending again only says it is already with Kadao.
    const earlier = await ctx.db.query("partnerLeads").withIndex("by_tenantId_and_phone", (q) => q.eq("tenantId", tenant._id).eq("phone", phone)).order("desc").take(5);
    if (earlier.some((l) => l.status === "new" || l.status === "contacted")) return { ok: true as const, already: true };
    // A phone or email an admin marked as spam goes straight to Spam, without telling the admins.
    const sameEmail = email ? await ctx.db.query("partnerLeads").withIndex("by_tenantId_and_email", (q) => q.eq("tenantId", tenant._id).eq("email", email)).order("desc").take(5) : [];
    const spam = [...earlier, ...sameEmail].some((l) => l.status === "spam");
    const now = Date.now();
    // Spam already on file: answer as usual but keep nothing, so a bot cannot fill the day's cap for real people.
    if (spam) return { ok: true as const, already: false };
    const today = await ctx.db.query("partnerLeads").withIndex("by_tenantId_and_submittedAt", (q) => q.eq("tenantId", tenant._id).gt("submittedAt", now - DAY_MS)).take(MAX_NEW_PER_DAY);
    if (today.length >= MAX_NEW_PER_DAY) throw new ConvexError({ code: "lead_limit" });

    const id = await ctx.db.insert("partnerLeads", {
      tenantId: tenant._id, kind: args.kind, name, phone, ...(email ? { email } : {}), ...(businessName ? { businessName } : {}),
      message, status: spam ? "spam" : "new", submittedAt: now,
    });
    await audit(ctx, { tenantId: tenant._id, actorId: null, action: "lead.submitted", entity: "partnerLeads", entityId: id, detail: args.kind });
    if (spam) return { ok: true as const, already: false };
    await notifyActiveRoles(ctx, tenant._id, ["admin", "super_admin"], `Access request: ${LEAD_LABEL[args.kind]}`, `${name}${businessName ? ` (${businessName})` : ""} wants to work with Kadao. Call them back from Access requests.`);
    return { ok: true as const, already: false };
  },
});

// ───────────────────────── admins ─────────────────────────

/** More accounts than this on one number says nothing about who sent the request. */
const MAX_ACCOUNTS = 3;

/**
 * Accounts in this town with the request's mobile number or email. People type their own number, so a match is a
 * hint for the admin who calls them, never proof: nothing is given without the admin pressing the button.
 */
async function accountsOf(ctx: QueryCtx, lead: Doc<"partnerLeads">, superAdmin: boolean) {
  const byPhone = (phone: string) => ctx.db.query("profiles").withIndex("by_tenantId_and_phone", (q) => q.eq("tenantId", lead.tenantId).eq("phone", phone)).take(MAX_ACCOUNTS);
  // Account pages keep the number as typed ("+639…" or "09…").
  const phones = [...await byPhone(lead.phone), ...await byPhone(`+63${lead.phone.slice(1)}`)];
  const email = lead.email;
  const emails = email ? await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", email)).take(MAX_ACCOUNTS) : [];
  const found = new Map([...emails, ...phones].map((p) => [p._id, p]));
  return [...found.values()].filter((p) => p.tenantId === lead.tenantId && !p.deletedAt).slice(0, MAX_ACCOUNTS).map((p) => ({
    id: p._id, name: p.name, username: p.username, roles: p.roles, suspended: p.suspended,
    sameEmail: emails.some((e) => e._id === p._id), samePhone: phones.some((e) => e._id === p._id),
    /** The super admin gives roles, but not to themselves or another super admin (adminUsers.setRoles). */
    canGiveRole: superAdmin && !p.suspended && !p.roles.includes("super_admin"),
  }));
}

export const list = query({
  args: { status: leadStatus, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await ctx.db.query("partnerLeads")
      .withIndex("by_tenantId_and_status_and_submittedAt", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      .order(status === "new" ? "asc" : "desc").paginate({ ...paginationOpts, numItems: Math.min(25, paginationOpts.numItems) });
    return {
      ...result,
      page: await Promise.all(result.page.map(async (lead) => ({
        ...lead,
        accounts: status === "new" || status === "contacted" ? await accountsOf(ctx, lead, me.activeRole === "super_admin") : [],
        handledByName: lead.handledBy ? (await ctx.db.get("profiles", lead.handledBy))?.name ?? null : null,
      }))),
    };
  },
});

export const newCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    return (await ctx.db.query("partnerLeads").withIndex("by_tenantId_and_status_and_submittedAt", (q) => q.eq("tenantId", me.tenantId).eq("status", "new")).take(100)).length;
  },
});

/** The admin records what happened: called back, invited, account made, or declined, with a note. */
export const update = mutation({
  args: { leadId: v.id("partnerLeads"), status: leadStatus, note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { leadId, status, note }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const lead = await ctx.db.get("partnerLeads", leadId);
    if (!lead || lead.tenantId !== me.tenantId) throw new ConvexError({ code: "lead_not_found" });
    const clean = note === undefined ? undefined : note.trim().slice(0, 1000);
    await ctx.db.patch("partnerLeads", leadId, { status, ...(clean !== undefined ? { note: clean } : {}), handledBy: me._id, handledAt: Date.now() });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "lead.updated", entity: "partnerLeads", entityId: leadId, detail: status });
    return null;
  },
});

/** Daily: requests closed (invited, account made or declined) more than 90 days ago, and spam after 30 days, are deleted (privacy). */
export const purgeClosed = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const before = Date.now() - RETENTION_DAYS.closedAccessRequests * DAY_MS;
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      for (const status of ["invited", "account_created", "declined"] as const) {
        const old = await ctx.db.query("partnerLeads").withIndex("by_tenantId_and_status_and_submittedAt", (q) =>
          q.eq("tenantId", tenant._id).eq("status", status).lt("submittedAt", before)).take(200);
        for (const lead of old) if ((lead.handledAt ?? lead.submittedAt) < before) await ctx.db.delete("partnerLeads", lead._id);
      }
      const spamBefore = Date.now() - RETENTION_DAYS.spamAccessRequests * DAY_MS;
      const spam = await ctx.db.query("partnerLeads").withIndex("by_tenantId_and_status_and_submittedAt", (q) =>
        q.eq("tenantId", tenant._id).eq("status", "spam").lt("submittedAt", spamBefore)).take(200);
      for (const lead of spam) if ((lead.handledAt ?? lead.submittedAt) < spamBefore) await ctx.db.delete("partnerLeads", lead._id);
    }
    return null;
  },
});
