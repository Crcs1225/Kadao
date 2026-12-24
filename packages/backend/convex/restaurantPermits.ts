import { dayText, RESTAURANT_PAPER_LABEL } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { notifyBooking } from "./lib/notifications";
import { deletePaperFile, dropExpiredPermitFiles, rejectionNote, remindPaper, requireExpiry, requireNotLapsed, takePaperFile, tellAdmins } from "./lib/papers";
import { privateMediaUrl } from "./lib/privateMedia";
import { requireNotAboutMe } from "./lib/town";

/**
 * G-06 (decided 2026-12-14): a restaurant is Verified with a business permit or a barangay business clearance on file
 * (small carinderias often have only the clearance). The owner uploads it with its expiry date; the admin checks it, or
 * records a paper seen in person. Reminders go 30, 7 and 1 days before it expires; when it lapses, the badge goes (orders go on).
 */

const kindArg = v.union(v.literal("business_permit"), v.literal("barangay_clearance"));

async function ownRestaurant(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "restaurant:manage_listing");
  const restaurant = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
  if (!restaurant) throw new ConvexError({ code: "no_restaurant_listing" });
  return { me, restaurant };
}

// ───────────────────────── owner ─────────────────────────

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { restaurant: r } = await ownRestaurant(ctx);
    const u = r.permitUpload;
    return {
      permit: r.permit ?? null,
      fileUrl: r.permitFileId ? await privateMediaUrl(ctx, r.permitFileId) : null,
      upload: u ? { kind: u.kind, status: u.status, expiresOn: u.expiresOn, submittedAt: u.submittedAt, note: u.note ?? null, fileUrl: await privateMediaUrl(ctx, u.fileId) } : null,
    };
  },
});

/** Send the paper (photo or PDF), its kind and expiry date to the admin. Replaces an earlier upload. */
export const submit = mutation({
  args: { fileId: v.id("_storage"), kind: kindArg, expiresOn: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, restaurant: r } = await ownRestaurant(ctx);
    requireExpiry(args.expiresOn, "permit");
    await takePaperFile(ctx, me, "restaurant_permit", args.fileId, r.permitUpload?.fileId);
    await ctx.db.patch("restaurants", r._id, { permitUpload: { fileId: args.fileId, kind: args.kind, expiresOn: args.expiresOn, submittedAt: Date.now(), status: "submitted" } });
    await tellAdmins(ctx, r.tenantId, `${RESTAURANT_PAPER_LABEL[args.kind]} to check`, `${r.name} uploaded a ${RESTAURANT_PAPER_LABEL[args.kind].toLowerCase()} valid until ${dayText(args.expiresOn, true)}. Check it in Restaurants.`);
    await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "restaurant.permit_submitted", entity: "restaurants", entityId: r._id, detail: `${args.kind} expires ${args.expiresOn}` });
    return null;
  },
});

// ───────────────────────── admin ─────────────────────────

export const queue = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId))
      .filter((q) => q.eq(q.field("permitUpload.status"), "submitted")).take(100);
    return await Promise.all(rows.map(async (r) => ({
      restaurantId: r._id, name: r.name, kind: r.permitUpload!.kind, expiresOn: r.permitUpload!.expiresOn, submittedAt: r.permitUpload!.submittedAt,
      fileUrl: await privateMediaUrl(ctx, r.permitUpload!.fileId), current: r.permit ?? null,
    })));
  },
});

/** Accept (on file until its expiry: Verified) or reject with a note the owner sees. */
export const decide = mutation({
  args: { restaurantId: v.id("restaurants"), accept: v.boolean(), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const r = await ctx.db.get("restaurants", args.restaurantId);
    const upload = r?.permitUpload;
    if (!r || r.tenantId !== me.tenantId || !upload || upload.status !== "submitted") throw new ConvexError({ code: "permit_not_waiting" });
    requireNotAboutMe(me, r.ownerId);
    if (args.accept) {
      requireNotLapsed(upload.expiresOn);
      if (r.permitFileId !== upload.fileId) await deletePaperFile(ctx, r.permitFileId);
      await ctx.db.patch("restaurants", r._id, { permit: { kind: upload.kind, expiresOn: upload.expiresOn }, permitFileId: upload.fileId, permitUpload: undefined, permitNotice: undefined });
      await notifyBooking(ctx, r.tenantId, r.ownerId, `${RESTAURANT_PAPER_LABEL[upload.kind]} accepted`, `It is on file until ${dayText(upload.expiresOn, true)}. ${r.name} is Verified on Kadao.`);
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "restaurant.permit_accepted", entity: "restaurants", entityId: r._id, detail: `${upload.kind} until ${upload.expiresOn}` });
    } else {
      const note = rejectionNote(args.note);
      await ctx.db.patch("restaurants", r._id, { permitUpload: { ...upload, status: "rejected", note } });
      await notifyBooking(ctx, r.tenantId, r.ownerId, `${RESTAURANT_PAPER_LABEL[upload.kind]} not accepted`, `${note} Upload a clear copy of the current paper on your dashboard.`);
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "restaurant.permit_rejected", entity: "restaurants", entityId: r._id, detail: note });
    }
    return null;
  },
});

/** The admin saw the paper in person: put it on file without an upload (or clear it with `kind: null`). */
export const record = mutation({
  args: { restaurantId: v.id("restaurants"), kind: v.union(kindArg, v.null()), expiresOn: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const r = await ctx.db.get("restaurants", args.restaurantId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "restaurant_not_found" });
    requireNotAboutMe(me, r.ownerId);
    if (args.kind !== null) requireExpiry(args.expiresOn, "permit");
    // The file of an earlier paper no longer matches what is on file: delete it.
    await deletePaperFile(ctx, r.permitFileId);
    await ctx.db.patch("restaurants", r._id, {
      permit: args.kind === null ? undefined : { kind: args.kind, expiresOn: args.expiresOn! }, permitFileId: undefined, permitNotice: undefined,
    });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "restaurant.permit_recorded", entity: "restaurants", entityId: r._id, detail: args.kind ? `${args.kind} until ${args.expiresOn}` : "cleared" });
    return null;
  },
});

// ───────────────────────── daily reminders ─────────────────────────

/** Daily: remind owners 30, 7 and 1 days before the paper expires, tell them and the admins when it lapsed, delete files long expired. */
export const remindExpiring = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let sent = 0;
    for (const r of await ctx.db.query("restaurants").take(2000)) {
      const dropped = await dropExpiredPermitFiles(ctx, r);
      if (dropped) await ctx.db.patch("restaurants", r._id, dropped);
      if (!r.permit) continue;
      const notice = await remindPaper(ctx, {
        tenantId: r.tenantId, ownerId: r.ownerId, owner: r.name, label: RESTAURANT_PAPER_LABEL[r.permit.kind], expiresOn: r.permit.expiresOn, lastNotice: r.permitNotice,
        renew: "Upload the renewed one on your dashboard to keep your Verified badge.",
        lapsed: `${r.name} has no Verified badge until you upload the renewed one on your dashboard.`,
        lapsedForAdmins: `${r.name} has no Verified badge until a renewed paper is on file.`,
      });
      if (!notice) continue;
      await ctx.db.patch("restaurants", r._id, { permitNotice: notice });
      sent++;
    }
    return sent;
  },
});
