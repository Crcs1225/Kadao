import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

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
