/// <reference path="./sharp-wasm.d.ts" />
"use node";

import { Buffer } from "node:buffer";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

/** This file runs in Node, where a call takes at most 5 MB in all. */
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_STORED_BYTES = 2 * 1024 * 1024;
const ALLOWED_FORMATS: Record<string, string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };

export const store = internalAction({
  args: { bookingId: v.id("bookings"), bytes: v.bytes(), mime: v.string() },
  returns: v.null(),
  handler: async (ctx, { bookingId, bytes, mime }) => {
    if (!Object.hasOwn(ALLOWED_FORMATS, mime) || bytes.byteLength < 4 || bytes.byteLength > MAX_BYTES) {
      throw new ConvexError({ code: "invalid_spot_photo" });
    }
    await ctx.runQuery(internal.catalog.checkSpotPhotoAccess, { bookingId });
    await ctx.runMutation(internal.media.reserveUpload, { bytes: bytes.byteLength });

    let cleaned: Uint8Array<ArrayBuffer>;
    try {
      // Convex's Linux ARM64 runtime may install Sharp without its optional native binary.
      // Reference the WASM binding explicitly so Convex ships it with the Node action.
      if (process.platform === "linux" && process.arch === "arm64") await import("@img/sharp-wasm32/sharp.node");
      const { default: sharp } = await import("sharp");
      const image = sharp(Buffer.from(bytes), { limitInputPixels: 24_000_000, failOn: "warning" });
      const metadata = await image.metadata();
      if (metadata.format !== ALLOWED_FORMATS[mime]) throw new Error("Unexpected photo format");
      // Sharp discards metadata by default. Apply orientation to pixels before saving.
      const output = await image.autoOrient().resize({ width: 1440, height: 1440, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 }).toBuffer();
      if (output.byteLength > MAX_STORED_BYTES) throw new Error("Encoded photo is too large");
      cleaned = Uint8Array.from(output);
    } catch {
      throw new ConvexError({ code: "invalid_spot_photo" });
    }

    const photoId = await ctx.storage.store(new Blob([cleaned], { type: "image/webp" }));
    try {
      await ctx.runMutation(internal.catalog.saveSpotPhoto, { bookingId, photoId });
    } catch (error) {
      await Promise.allSettled([ctx.storage.delete(photoId)]);
      throw error;
    }
    return null;
  },
});
