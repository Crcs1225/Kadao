import { RETENTION_DAYS } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { env, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { emailAllowed, emailBody, emailEnabled, RESERVED, sendCountedEmail } from "./lib/emailBudget";
import { purgeDailyCounters, takeDailySlot } from "./lib/dailyCounter";
import { spendBotPass } from "./lib/botPass";
import { tenantBySlug } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";

/**
 * "Notify me" for services that are coming soon (decided 2026-12-14): Rentals (self-drive) and Entertainment
 * (bands, live music, events). A tourist leaves an email and consent; Kadao sends one "tap to confirm" email (at
 * most 20 a day per town, so the email budget stays with bookings). Confirmed addresses get ONE email when a super
 * admin opens the service, then are deleted. Unconfirmed rows go after 7 days, every row after 12 months.
 */

export const waitService = v.union(v.literal("rentals"), v.literal("entertainment"));
type WaitService = Doc<"serviceWaitlist">["service"];

const SERVICE_LABEL: Record<WaitService, { name: string; path: string }> = {
  rentals: { name: "Rentals", path: "/rentals" },
  entertainment: { name: "Entertainment", path: "/entertainment" },
};
const CONFIRMS_PER_DAY = 20;
/** Launch emails per run of the hourly job (each is one email from the daily budget). */
const LAUNCH_BATCH = 20;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COUNTER_KEY = "waitlist_confirm";

const siteUrl = () => (env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sendConfirm(ctx: MutationCtx, row: { email: string; token: string; service: WaitService }) {
  const { name } = SERVICE_LABEL[row.service];
  const subject = `Confirm: tell me when ${name} opens on Kadao`;
  const mail = emailBody(subject, [
    `Someone (we hope you) asked Kadao to email this address once when ${name} opens in Bolinao.`,
    "Tap the button to confirm. If it wasn't you, ignore this email: we delete unconfirmed addresses after 7 days.",
    `To remove your address at any time: ${siteUrl()}/notify/remove?token=${row.token}`,
  ], { label: "Confirm", url: `${siteUrl()}/notify/confirm?token=${row.token}` });
  return await sendCountedEmail(ctx, { kind: "notice", to: row.email, subject, ...mail });
}

/** Public: join the list for one coming-soon service. */
export const join = mutation({
  args: {
    tenantSlug: v.string(),
    service: waitService,
    email: v.string(),
    consent: v.boolean(),
    /** Hidden field people never fill in; bots that fill in every field are dropped quietly. */
    website: v.optional(v.string()),
  },
  returns: v.object({ ok: v.literal(true), already: v.boolean() }),
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (args.website) return { ok: true as const, already: false };
    await spendBotPass(ctx, "notify", args.email);
    const email = args.email.trim().toLowerCase();
    if (!args.consent) throw new ConvexError({ code: "waitlist_consent" });
    if (email.length > 254 || !EMAIL.test(email) || RESERVED.test(email)) throw new ConvexError({ code: "invalid_details", fields: ["email"] });

    const now = Date.now();
    const existing = await ctx.db.query("serviceWaitlist").withIndex("by_tenantId_and_service_and_email", (q) =>
      q.eq("tenantId", tenant._id).eq("service", args.service).eq("email", email)).unique();
    // Confirmed already, or a confirm email went out in the last day: say so, send nothing new.
    if (existing && (existing.confirmedAt !== undefined || existing.createdAt > now - DAY_MS)) return { ok: true as const, already: true };

    // No email set up on this deployment: say sign-ups are closed, not that the day is full.
    if (!emailEnabled()) throw new ConvexError({ code: "waitlist_unavailable" });
    if (!(await takeDailySlot(ctx, tenant._id, COUNTER_KEY, localDate(now), CONFIRMS_PER_DAY))) throw new ConvexError({ code: "waitlist_busy" });
    const token = newToken();
    if (!(await sendConfirm(ctx, { email, token, service: args.service }))) throw new ConvexError({ code: "waitlist_busy" });
    if (existing) await ctx.db.patch("serviceWaitlist", existing._id, { token, createdAt: now });
    else await ctx.db.insert("serviceWaitlist", { tenantId: tenant._id, service: args.service, email, token, createdAt: now });
    return { ok: true as const, already: false };
  },
});

const tokenArg = { token: v.string() };
const byToken = (ctx: MutationCtx, token: string) =>
  /^[0-9a-f]{32}$/.test(token) ? ctx.db.query("serviceWaitlist").withIndex("by_token", (q) => q.eq("token", token)).unique() : Promise.resolve(null);

/** The link in the confirm email. Returns the service, or null for an unknown or removed link. */
export const confirm = mutation({
  args: tokenArg,
  returns: v.union(waitService, v.null()),
  handler: async (ctx, { token }) => {
    const row = await byToken(ctx, token);
    if (!row) return null;
    if (row.confirmedAt === undefined) await ctx.db.patch("serviceWaitlist", row._id, { confirmedAt: Date.now() });
    return row.service;
  },
});

/** "Remove me": deletes the address at once. */
export const remove = mutation({
  args: tokenArg,
  returns: v.union(waitService, v.null()),
  handler: async (ctx, { token }) => {
    const row = await byToken(ctx, token);
    if (!row) return null;
    await ctx.db.delete("serviceWaitlist", row._id);
    return row.service;
  },
});

// ───────────────────────── admins ─────────────────────────

const COUNT_LIMIT = 5000;

/** How many confirmed people wait for each service, and whether its launch email is going out. Never the emails. */
export const counts = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const out = [] as { service: WaitService; name: string; waiting: number; launch: { startedAt: number; sent: number; done: boolean } | null }[];
    for (const service of ["rentals", "entertainment"] as const) {
      const rows = await ctx.db.query("serviceWaitlist").withIndex("by_tenantId_and_service_and_confirmedAt", (q) =>
        q.eq("tenantId", me.tenantId).eq("service", service).gt("confirmedAt", 0)).take(COUNT_LIMIT);
      const launch = await ctx.db.query("waitlistLaunches").withIndex("by_tenantId_and_service", (q) => q.eq("tenantId", me.tenantId).eq("service", service)).order("desc").first();
      out.push({ service, name: SERVICE_LABEL[service].name, waiting: rows.length, launch: launch ? { startedAt: launch.startedAt, sent: launch.sent, done: launch.doneAt !== undefined } : null });
    }
    return { superAdmin: me.activeRole === "super_admin", services: out };
  },
});

/** Super admin: the service is open. Email everyone confirmed, once, in batches inside the email budget. */
export const startLaunch = mutation({
  args: { service: waitService },
  returns: v.null(),
  handler: async (ctx, { service }) => {
    const me = await requirePermission(ctx, "verification:manage");
    if (me.activeRole !== "super_admin") throw new ConvexError({ code: "forbidden" });
    const running = await ctx.db.query("waitlistLaunches").withIndex("by_tenantId_and_service", (q) => q.eq("tenantId", me.tenantId).eq("service", service)).order("desc").first();
    if (running && running.doneAt === undefined) return null;
    const id = await ctx.db.insert("waitlistLaunches", { tenantId: me.tenantId, service, startedAt: Date.now(), startedBy: me._id, sent: 0 });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "waitlist.launch", entity: "waitlistLaunches", entityId: id, detail: service });
    await ctx.scheduler.runAfter(0, internal.serviceWaitlist.sendLaunchBatch, {});
    return null;
  },
});

/** Hourly (and right after a launch): send the next launch emails while the budget allows, deleting each address. */
export const sendLaunchBatch = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const open = await ctx.db.query("waitlistLaunches").withIndex("by_doneAt", (q) => q.eq("doneAt", undefined)).take(10);
    for (const launch of open) {
      const { name, path } = SERVICE_LABEL[launch.service];
      const rows = await ctx.db.query("serviceWaitlist").withIndex("by_tenantId_and_service_and_confirmedAt", (q) =>
        q.eq("tenantId", launch.tenantId).eq("service", launch.service).gt("confirmedAt", 0)).take(LAUNCH_BATCH);
      let sent = 0;
      for (const row of rows) {
        if (!(await emailAllowed(ctx, "notice"))) break;
        const subject = `${name} is now open on Kadao`;
        const mail = emailBody(subject, [
          `You asked us to tell you when ${name} opens in Bolinao. It's open now.`,
          "This was the only email we promised: we have deleted your address from the list.",
        ], { label: `Open ${name}`, url: `${siteUrl()}${path}` });
        if (!(await sendCountedEmail(ctx, { kind: "notice", to: row.email, subject, ...mail }))) break;
        await ctx.db.delete("serviceWaitlist", row._id);
        sent += 1;
      }
      const left = rows.length - sent;
      const done = rows.length < LAUNCH_BATCH && left === 0;
      if (done) {
        // Nobody confirmed is left; addresses never confirmed won't get anything, so they go too.
        const unconfirmed = await ctx.db.query("serviceWaitlist").withIndex("by_tenantId_and_service_and_confirmedAt", (q) =>
          q.eq("tenantId", launch.tenantId).eq("service", launch.service).eq("confirmedAt", undefined)).take(500);
        for (const row of unconfirmed) await ctx.db.delete("serviceWaitlist", row._id);
      }
      await ctx.db.patch("waitlistLaunches", launch._id, { sent: launch.sent + sent, ...(done ? { doneAt: Date.now() } : {}) });
    }
    return null;
  },
});

/** Daily: unconfirmed addresses after 7 days, any address after 12 months, and old daily counters. */
export const purge = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db.query("serviceWaitlist").withIndex("by_createdAt", (q) => q.lt("createdAt", now - RETENTION_DAYS.waitlist * DAY_MS)).take(500);
    for (const row of expired) await ctx.db.delete("serviceWaitlist", row._id);
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      for (const service of ["rentals", "entertainment"] as const) {
        const unconfirmed = await ctx.db.query("serviceWaitlist").withIndex("by_tenantId_and_service_and_confirmedAt", (q) =>
          q.eq("tenantId", tenant._id).eq("service", service).eq("confirmedAt", undefined)).take(500);
        for (const row of unconfirmed) if (row.createdAt < now - RETENTION_DAYS.unconfirmedWaitlist * DAY_MS) await ctx.db.delete("serviceWaitlist", row._id);
      }
    }
    for (const tenant of await ctx.db.query("tenants").take(50)) await purgeDailyCounters(ctx, tenant._id, COUNTER_KEY, localDate(now - DAY_MS));
    return null;
  },
});
