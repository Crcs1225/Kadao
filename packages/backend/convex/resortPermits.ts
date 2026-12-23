import { attachOwnedUpload } from "./media";
import { dayText, permitNoticeDue } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { isStayDate } from "./lib/stayInventory";
import { localDate } from "./lib/time";
import { ownResort } from "./lib/stays";
import { privateMediaUrl } from "./lib/privateMedia";
import { addNotification, notifyBooking } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { requireNotAboutMe } from "./lib/town";

/**
 * P1-13 AC1 and AC6: the resort owner uploads the business permit (photo or PDF) with its expiry
 * date; the Kadao admin checks it and puts it on file (which makes the place verified). The owner is
 * reminded 30, 7 and 1 days before it expires, and told when it lapses (the tier drops by itself).
 */

const MAX_PERMIT_BYTES = 10 * 1024 * 1024;

async function deleteFile(ctx: MutationCtx, id: Id<"_storage"> | undefined) {
  if (id && (await ctx.db.system.get("_storage", id))) await ctx.storage.delete(id);
}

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
    const meta = await ctx.db.system.get("_storage", args.fileId);
    const type = meta?.contentType ?? "";
    if (!meta || meta.size > MAX_PERMIT_BYTES || !(type.startsWith("image/") || type === "application/pdf")) {
      throw new ConvexError({ code: "invalid_permit_file" });
    }
    if (resort.permitUpload?.fileId !== args.fileId) await attachOwnedUpload(ctx, args.fileId, me._id, "resort_permit");
    if (!isStayDate(args.expiresOn) || args.expiresOn < localDate(Date.now())) throw new ConvexError({ code: "invalid_permit_expiry" });
    if (resort.permitUpload && resort.permitUpload.fileId !== args.fileId) await deleteFile(ctx, resort.permitUpload.fileId);
    await ctx.db.patch("resorts", resort._id, { permitUpload: { fileId: args.fileId, expiresOn: args.expiresOn, submittedAt: Date.now(), status: "submitted" } });
    await notifyActiveRoles(ctx, resort.tenantId, ["admin", "super_admin"], "Business permit to check", `${resort.name} uploaded a permit valid until ${dayText(args.expiresOn, true)}. Check it in Resorts.`);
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
      if (upload.expiresOn < localDate(Date.now())) throw new ConvexError({ code: "permit_upload_expired" });
      if (resort.permitFileId !== upload.fileId) await deleteFile(ctx, resort.permitFileId);
      await ctx.db.patch("resorts", resort._id, { permit: { status: "on_file", expiresOn: upload.expiresOn }, permitFileId: upload.fileId, permitUpload: undefined, permitNotice: undefined });
      await notifyBooking(ctx, resort.tenantId, resort.ownerId, "Business permit accepted", `Your permit is on file until ${dayText(upload.expiresOn, true)}. Guests can book ${resort.name} online.`);
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "resort.permit_accepted", entity: "resorts", entityId: resort._id, detail: `on file, expires ${upload.expiresOn}` });
    } else {
      const note = (args.note ?? "").trim();
      if (note.length < 3 || note.length > 300) throw new ConvexError({ code: "invalid_reason" });
      await ctx.db.patch("resorts", resort._id, { permitUpload: { ...upload, status: "rejected", note } });
      await notifyBooking(ctx, resort.tenantId, resort.ownerId, "Business permit not accepted", `${note} Upload a clear copy of the current permit in Listing.`);
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "resort.permit_rejected", entity: "resorts", entityId: resort._id, detail: note });
    }
    return null;
  },
});

// ───────────────────────── daily reminders ─────────────────────────

/** Daily: remind owners 30, 7 and 1 days before the permit expires, and tell them when it lapsed. */
export const remindExpiring = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const today = localDate(Date.now());
    let sent = 0;
    // Small towns have tens of places; the cap keeps the job bounded.
    for (const resort of await ctx.db.query("resorts").take(2000)) {
      const expiresOn = resort.permit?.status === "on_file" ? resort.permit.expiresOn : null;
      if (!expiresOn) continue;
      const due = permitNoticeDue(expiresOn, today);
      const key = `${expiresOn}:${due}`;
      if (due === null || resort.permitNotice === key) continue;
      const [title, body] = due === "expired"
        ? ["Business permit expired", `Your permit expired on ${dayText(expiresOn, true)}. ${resort.name} has no Verified badge until you upload the renewed permit in Listing.`]
        : [`Business permit expires in ${due} ${due === 1 ? "day" : "days"}`, `Your permit is on file until ${dayText(expiresOn, true)}. Upload the renewed permit in Listing so ${resort.name} keeps its Verified badge.`];
      await notifyBooking(ctx, resort.tenantId, resort.ownerId, title, body);
      await ctx.db.patch("resorts", resort._id, { permitNotice: key });
      sent++;
    }
    return sent;
  },
});
