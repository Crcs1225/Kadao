import { certificateValid, dayText, verificationTier } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { localDate } from "./lib/time";
import { addNotification, notifyBooking } from "./lib/notifications";
import { requireInTown, requireNotAboutMe } from "./lib/town";
import { strikeSummary } from "./lib/reliability";
import { assertDate, pageOptions } from "./lib/adminPages";
import { deletePaperFile, requireExpiry } from "./lib/papers";
import { deletePapersOf, refreshTrusted } from "./lib/trust";
import { pinnedStays } from "./catalog";

export const featuredStays = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) return [];
    return (await pinnedStays(ctx, tenant)).map(({ _id, name }) => ({ _id, name }));
  },
});

export const setStayPinned = mutation({
  args: { resortId: v.id("resorts"), pinned: v.boolean() },
  handler: async (ctx, { resortId, pinned }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const resort = await ctx.db.get("resorts", resortId);
    requireInTown(resort, me, "unknown_resort");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const ids = (await pinnedStays(ctx, tenant)).map((stay) => stay._id);
    if (ids.includes(resortId) === pinned) return;
    if (pinned && ids.length >= 8) throw new ConvexError({ code: "too_many_pinned_stays" });
    await ctx.db.patch("tenants", tenant._id, {
      featuredStayIds: pinned ? [...ids, resortId] : ids.filter((id) => id !== resortId),
    });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: pinned ? "resort.pin" : "resort.unpin", entity: "resorts", entityId: resortId });
  },
});

/** Admin: resorts (owners, permits, tiers) and guides (certificates, status), with their strikes (split from admin.ts, 2026-12-11). */
const resortRow = (r: Doc<"resorts">, onDate: string) => ({
  _id: r._id, name: r.name, stayType: r.stayType ?? "resort", promos: r.promos ?? [], permit: r.permit, tier: verificationTier(r.permit, onDate),
  /** What the super admin edits (listingAdmin.save). */
  details: {
    description: r.description, location: r.location ?? null, phone: r.contactPhone ?? "", facebookUrl: r.facebookUrl ?? "",
    instagramUrl: r.instagramUrl ?? "", websiteUrl: r.websiteUrl ?? "", businessEmail: r.businessEmail ?? "",
  },
});

export const resortPage = query({
  args: { onDate: v.string(), paginationOpts: paginationOptsValidator, ownership: v.optional(v.union(v.literal("free"), v.literal("owned"))) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await (args.ownership === "free"
      ? ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", null))
      : args.ownership === "owned"
        ? ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).gt("ownerId", null))
        : ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId))).paginate(pageOptions(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(result.page.map(async (row) => {
        const owner = row.ownerId ? await ctx.db.get("profiles", row.ownerId) : null;
        return { ...resortRow(row, args.onDate), owner: owner ? { name: owner.name, username: owner.username } : null, ...(await strikeSummary(ctx, row.tenantId, row._id)) };
      })),
    };
  },
});

export const resorts = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const docs = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200);
    return await Promise.all(docs.map(async (r) => ({ ...resortRow(r, args.onDate), ...(await strikeSummary(ctx, r.tenantId, r._id)) })));
  },
});

/** D-10: record the resort's permit. The tier (and online booking) follows from it. */
export const setResortPermit = mutation({
  args: {
    resortId: v.id("resorts"),
    permit: v.union(v.object({ status: v.union(v.literal("on_file"), v.literal("in_process")), expiresOn: v.union(v.string(), v.null()) }), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const resort = await ctx.db.get("resorts", args.resortId);
    requireInTown(resort, me, "unknown_resort");
    requireNotAboutMe(me, resort.ownerId);
    // On file means until a date: without one it would never be reminded, nor its file deleted.
    if (args.permit?.status === "on_file") requireExpiry(args.permit.expiresOn ?? undefined, "permit");
    else if (args.permit?.expiresOn) assertDate(args.permit.expiresOn);
    // The file of an earlier permit no longer matches what is on file: delete it, as for restaurants.
    const replaced = !args.permit || (resort.permit?.status === "on_file" && resort.permit.expiresOn !== args.permit.expiresOn);
    if (replaced) await deletePaperFile(ctx, resort.permitFileId);
    await ctx.db.patch("resorts", resort._id, { permit: args.permit, permitNotice: undefined, ...(replaced ? { permitFileId: undefined } : {}) });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "resort.set_permit", entity: "resorts", entityId: resort._id, detail: args.permit ? `${args.permit.status}, expires ${args.permit.expiresOn ?? "none"}` : "removed" });
    const [title, body] = !args.permit
      ? ["Business permit taken off", `Kadao took the permit of ${resort.name} off. Upload the current permit in Listing.`]
      : args.permit.status === "on_file"
        ? ["Business permit on file", `Kadao has the permit of ${resort.name} on file${args.permit.expiresOn ? ` until ${dayText(args.permit.expiresOn, true)}` : ""}.`]
        : ["Business permit in process", `Kadao noted that the permit of ${resort.name} is in process. Upload it in Listing when you have it.`];
    await notifyBooking(ctx, resort.tenantId, resort.ownerId, title, body);
    return null;
  },
});

// ───────────────────────── guides (P2-01) ─────────────────────────

async function guideRow(ctx: QueryCtx, g: Doc<"guides">, onDate: string) {
  const p = await ctx.db.get("profiles", g.profileId);
  return {
    _id: g._id, name: p?.name ?? "", username: p?.username ?? "", status: g.status, certificate: g.certificate,
    certificateValid: certificateValid(g.certificate, onDate), certificateUnchecked: g.certificateUnchecked ?? false, rating: g.rating, ratingCount: g.ratingCount, toursServed: g.toursServed,
    ...(await strikeSummary(ctx, g.tenantId, g._id)),
  };
}

export const guidePage = query({
  args: { onDate: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).paginate(pageOptions(args.paginationOpts));
    return { ...result, page: await Promise.all(result.page.map((row) => guideRow(ctx, row, args.onDate))) };
  },
});

export const guides = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = [];
    for (const status of ["pending", "approved", "suspended", "rejected"] as const) {
      const docs = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).take(200);
      for (const g of docs) {
        rows.push(await guideRow(ctx, g, args.onDate));
      }
    }
    return rows;
  },
});

/** P2-01: approve a guide (this also confirms the certificate they sent, if any), or reject an applicant, or suspend / reinstate. */
export const setGuideStatus = mutation({
  args: { guideId: v.id("guides"), status: v.union(v.literal("approved"), v.literal("rejected"), v.literal("suspended")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const g = await ctx.db.get("guides", args.guideId);
    requireInTown(g, me, "guide_not_found");
    requireNotAboutMe(me, g.profileId);
    if (args.status === "rejected" && g.status !== "pending") throw new ConvexError({ code: "invalid_status_change", from: g.status, to: args.status });
    if (args.status === g.status && !(args.status === "approved" && g.certificateUnchecked)) return null;
    await ctx.db.patch("guides", g._id, { status: args.status, ...(args.status === "approved" ? { certificateUnchecked: undefined } : {}) });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "guide.set_status", entity: "guides", entityId: g._id, detail: `${g.status} -> ${args.status}${g.certificate ? `, cert ${g.certificate.number} until ${g.certificate.expiresOn}` : ""}` });
    const onlyCertificate = args.status === "approved" && g.status === "approved";
    const title = onlyCertificate ? "Your guide certificate is checked" : args.status === "approved" ? "You are approved as a Kadao guide" : args.status === "suspended" ? "Your guide profile is paused" : "Your guide application was not approved";
    const body = onlyCertificate ? "It now counts toward your Kadao Trusted badge." : args.status === "approved" ? "Tourists can now find and book you on the days you mark available." : "Contact the Kadao admin or the LGU tourism office.";
    await addNotification(ctx, { tenantId: g.tenantId, profileId: g.profileId, title, body });
    return null;
  },
});
