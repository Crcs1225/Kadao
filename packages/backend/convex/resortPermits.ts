import { dayText } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internalMutation, mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { deletePaperFile, dropExpiredPermitFiles, rejectionNote, remindPaper, requireExpiry, requireNotLapsed, takePaperFile, tellAdmins } from "./lib/papers";
import { ownResort } from "./lib/stays";
import { privateMediaUrl } from "./lib/privateMedia";
import { notifyBooking } from "./lib/notifications";
import { requireNotAboutMe } from "./lib/town";

/**
 * P1-13 AC1 and AC6: the resort owner uploads the business permit (photo or PDF) with its expiry
 * date; the Kadao admin checks it and puts it on file (which makes the place verified). The owner is
 * reminded 30, 7 and 1 days before it expires, and told when it lapses (the tier drops by itself).
 */

// ───────────────────────── owner ─────────────────────────

/** The owner's permit: what is on file, and an upload waiting for (or rejected by) the admin. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { resort } = await ownResort(ctx);
    const u = resort.permitUpload;
    return {
      permit: resort.permit,
      fileUrl: resort.permitFileId ? await privateMediaUrl(ctx, resort.permitFileId) : null,
      upload: u ? { status: u.status, expiresOn: u.expiresOn, submittedAt: u.submittedAt, note: u.note ?? null, fileUrl: await privateMediaUrl(ctx, u.fileId) } : null,
    };
  },
});

/** Send the uploaded permit file and its expiry date to the admin. Replaces an earlier upload. */
export const submit = mutation({
  args: { fileId: v.id("_storage"), expiresOn: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, resort } = await ownResort(ctx);
    requireExpiry(args.expiresOn, "permit");
    await takePaperFile(ctx, me, "resort_permit", args.fileId, resort.permitUpload?.fileId);
    await ctx.db.patch("resorts", resort._id, { permitUpload: { fileId: args.fileId, expiresOn: args.expiresOn, submittedAt: Date.now(), status: "submitted" } });
    await tellAdmins(ctx, resort.tenantId, "Business permit to check", `${resort.name} uploaded a permit valid until ${dayText(args.expiresOn, true)}. Check it in Resorts.`);
    await audit(ctx, { tenantId: resort.tenantId, actorId: me._id, action: "resort.permit_submitted", entity: "resorts", entityId: resort._id, detail: `expires ${args.expiresOn}` });
    return null;
  },
});

// ───────────────────────── admin ─────────────────────────

/** Permits owners uploaded that wait for the admin. */
export const queue = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const waiting = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId))
      .filter((q) => q.eq(q.field("permitUpload.status"), "submitted")).take(100);
    return await Promise.all(waiting.map(async (r) => ({
      resortId: r._id, name: r.name, expiresOn: r.permitUpload!.expiresOn, submittedAt: r.permitUpload!.submittedAt,
      fileUrl: await privateMediaUrl(ctx, r.permitUpload!.fileId), current: r.permit,
    })));
  },
});

/** Accept (the permit goes on file until its expiry, the place becomes verified) or reject with a note. */
export const decide = mutation({
  args: { resortId: v.id("resorts"), accept: v.boolean(), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const resort = await ctx.db.get("resorts", args.resortId);
    const upload = resort?.permitUpload;
    if (!resort || resort.tenantId !== me.tenantId || !upload || upload.status !== "submitted") throw new ConvexError({ code: "permit_not_waiting" });
    requireNotAboutMe(me, resort.ownerId);
    if (args.accept) {
      requireNotLapsed(upload.expiresOn);
      if (resort.permitFileId !== upload.fileId) await deletePaperFile(ctx, resort.permitFileId);
      await ctx.db.patch("resorts", resort._id, { permit: { status: "on_file", expiresOn: upload.expiresOn }, permitFileId: upload.fileId, permitUpload: undefined, permitNotice: undefined });
      await notifyBooking(ctx, resort.tenantId, resort.ownerId, "Business permit accepted", `Your permit is on file until ${dayText(upload.expiresOn, true)}. ${resort.name} has the Verified badge.`);
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "resort.permit_accepted", entity: "resorts", entityId: resort._id, detail: `on file, expires ${upload.expiresOn}` });
    } else {
      const note = rejectionNote(args.note);
      await ctx.db.patch("resorts", resort._id, { permitUpload: { ...upload, status: "rejected", note } });
      await notifyBooking(ctx, resort.tenantId, resort.ownerId, "Business permit not accepted", `${note} Upload a clear copy of the current permit in Listing.`);
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "resort.permit_rejected", entity: "resorts", entityId: resort._id, detail: note });
    }
    return null;
  },
});

// ───────────────────────── daily reminders ─────────────────────────

/** Daily: remind owners before the permit expires, tell them and the admins when it lapsed, delete files long expired. */
export const remindExpiring = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let sent = 0;
    // Small towns have tens of places; the cap keeps the job bounded.
    for (const resort of await ctx.db.query("resorts").take(2000)) {
      const dropped = await dropExpiredPermitFiles(ctx, resort);
      if (dropped) await ctx.db.patch("resorts", resort._id, dropped);
      const expiresOn = resort.permit?.status === "on_file" ? resort.permit.expiresOn : null;
      if (!expiresOn) continue;
      const notice = await remindPaper(ctx, {
        tenantId: resort.tenantId, ownerId: resort.ownerId, owner: resort.name, label: "Business permit", expiresOn, lastNotice: resort.permitNotice,
        renew: `Upload the renewed permit in Listing so ${resort.name} keeps its Verified badge.`,
        lapsed: `${resort.name} has no Verified badge until you upload the renewed permit in Listing.`,
        lapsedForAdmins: `${resort.name} has no Verified badge until a renewed permit is on file.`,
      });
      if (!notice) continue;
      await ctx.db.patch("resorts", resort._id, { permitNotice: notice });
      sent++;
    }
    return sent;
  },
});
