import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

/** Delete a bounded batch and schedule the next batch in the same transaction. */
export async function deleteSpotPhotosOf(ctx: MutationCtx, authorId: Id<"profiles">) {
  const batchSize = 100;
  const rows = await ctx.db.query("spotPhotos").withIndex("by_authorId", (q) => q.eq("authorId", authorId)).take(batchSize);
  for (const row of rows) {
    if (row.photoId) await ctx.storage.delete(row.photoId);
    await ctx.db.delete("spotPhotos", row._id);
  }
  if (rows.length === batchSize) await ctx.scheduler.runAfter(0, internal.me.purgeDeletedAccountSpotPhotos, { authorId });
}

export async function spotForCompletedRide(ctx: QueryCtx, booking: Doc<"bookings">) {
  if (booking.status !== "completed" || !booking.destinationSlug) return null;
  const slug = booking.destinationSlug;
  return ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) =>
    q.eq("tenantId", booking.tenantId).eq("slug", slug)).unique();
}

export async function bookingSpotPhoto(ctx: QueryCtx, booking: Doc<"bookings">) {
  const spot = await spotForCompletedRide(ctx, booking);
  if (!spot) return null;
  const photo = await ctx.db.query("spotPhotos").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).unique();
  return { slug: spot.slug, name: spot.name, status: photo?.status ?? null };
}
