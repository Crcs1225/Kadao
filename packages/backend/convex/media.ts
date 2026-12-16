import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requirePermission, requireProfile } from "./lib/auth";

import { mediaPurpose } from "./schema";
type Purpose = typeof mediaPurpose.type;

const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING = 24;

async function uploader(ctx: QueryCtx, purpose: Purpose) {
  if (purpose === "resort_permit") return await requirePermission(ctx, "resort:manage_listing");
  if (purpose === "restaurant_photo" || purpose === "restaurant_permit") return await requirePermission(ctx, "restaurant:manage_listing");
  if (purpose === "payment_proof") return await requirePermission(ctx, "booking:create");
  if (purpose === "payment_qr") return await requirePermission(ctx, "payment:configure");
  if (purpose === "blog_cover" || purpose === "blog_image") return await requirePermission(ctx, "content:edit");
  if (purpose === "listing_photo") return await requirePermission(ctx, "data:edit");
  if (purpose === "restaurant_claim") {
    return await requirePermission(ctx, "booking:create").catch(() => requirePermission(ctx, "restaurant:manage_listing"));
  }
  return await requireProfile(ctx);
}

function allowedFile(purpose: Purpose, mime: string, bytes: ArrayBuffer) {
  const max = (purpose === "resort_permit" || purpose === "restaurant_permit" || purpose === "partner_paper" || purpose === "trust_paper" ? 10 : 5) * 1024 * 1024;
  if (bytes.byteLength === 0 || bytes.byteLength > max) return false;
  const data = new Uint8Array(bytes);
  if (mime === "image/jpeg") return data[0] === 255 && data[1] === 216 && data[2] === 255;
  if (mime === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => data[index] === byte);
  const head = String.fromCharCode(...data.slice(0, 12));
  if (mime === "image/webp") return head.startsWith("RIFF") && head.endsWith("WEBP");
  if (purpose === "profile_photo") return false;
  if (mime === "application/pdf") return (purpose === "resort_permit" || purpose === "restaurant_permit" || purpose === "partner_paper" || purpose === "trust_paper") && head.startsWith("%PDF-");
  if (mime === "image/gif") return head.startsWith("GIF87a") || head.startsWith("GIF89a");
  if (mime === "image/bmp") return head.startsWith("BM");
  return /^image\/(heic|heif|avif)$/.test(mime) && head.slice(4, 8) === "ftyp";
}

export const reserveUpload = internalMutation({
  args: { purpose: v.optional(mediaPurpose), bytes: v.number() },
  returns: v.id("profiles"),
  handler: async (ctx, { purpose, bytes }) => {
    const person = purpose ? await uploader(ctx, purpose) : await requireProfile(ctx);
    if (!Number.isSafeInteger(bytes) || bytes < 1) throw new ConvexError({ code: "invalid_upload_file" });
    if (purpose) {
      const pending = await ctx.db.query("mediaUploads").withIndex("by_profileId", (q) => q.eq("profileId", person._id)).take(MAX_PENDING);
      if (pending.length === MAX_PENDING) throw new ConvexError({ code: "too_many_pending_uploads" });
    }
    const now = Date.now();
    const budget = person.uploadBudget && person.uploadBudget.until > now
      ? person.uploadBudget
      : { until: now + 60_000, requests: 0, bytes: 0 };
    if (budget.requests >= 12 || budget.bytes + bytes > 24 * 1024 * 1024) {
      throw new ConvexError({ code: "upload_rate_limited", retryAfterMs: budget.until - now });
    }
    await ctx.db.patch("profiles", person._id, { uploadBudget: { ...budget, requests: budget.requests + 1, bytes: budget.bytes + bytes } });
    return person._id;
  },
});

export const registerUpload = internalMutation({
  args: { storageId: v.id("_storage"), profileId: v.id("profiles"), purpose: mediaPurpose },
  returns: v.null(),
  handler: async (ctx, args) => {
    const person = await uploader(ctx, args.purpose);
    if (person._id !== args.profileId) throw new ConvexError({ code: "upload_not_owned" });
    const pending = await ctx.db.query("mediaUploads").withIndex("by_profileId", (q) => q.eq("profileId", person._id)).take(MAX_PENDING);
    if (pending.length === MAX_PENDING) throw new ConvexError({ code: "too_many_pending_uploads" });
    await ctx.db.insert("mediaUploads", { ...args, expiresAt: Date.now() + UPLOAD_TTL_MS });
    return null;
  },
});

export const upload = action({
  args: { purpose: mediaPurpose, mime: v.string(), bytes: v.bytes() },
  returns: v.id("_storage"),
  handler: async (ctx, { purpose, mime, bytes }): Promise<Id<"_storage">> => {
    if (!allowedFile(purpose, mime, bytes)) throw new ConvexError({ code: "invalid_upload_file" });
    const profileId: Id<"profiles"> = await ctx.runMutation(internal.media.reserveUpload, { purpose, bytes: bytes.byteLength });
    const storageId = await ctx.storage.store(new Blob([bytes], { type: mime }));
    try {
      await ctx.runMutation(internal.media.registerUpload, { storageId, profileId, purpose });
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
    return storageId;
  },
});

/** Consume the receipt in the same transaction that attaches the file. */
export async function attachOwnedUpload(ctx: MutationCtx, storageId: Id<"_storage">, profileId: Id<"profiles">, purpose: Purpose) {
  const upload = await ctx.db.query("mediaUploads").withIndex("by_storageId", (q) => q.eq("storageId", storageId)).unique();
  if (!upload || upload.profileId !== profileId || upload.purpose !== purpose || upload.expiresAt <= Date.now()) {
    throw new ConvexError({ code: "upload_not_owned" });
  }
  await ctx.db.delete("mediaUploads", upload._id);
}

export const expireUploads = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const batch = await ctx.db.query("mediaUploads").withIndex("by_expiresAt", (q) => q.lte("expiresAt", Date.now())).take(100);
    for (const upload of batch) {
      await ctx.storage.delete(upload.storageId);
      await ctx.db.delete("mediaUploads", upload._id);
    }
    if (batch.length === 100) await ctx.scheduler.runAfter(0, internal.media.expireUploads, {});
    return null;
  },
});
