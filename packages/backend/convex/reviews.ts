import { ConvexError, v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { requirePermission } from "./lib/auth";

/** Seeded drivers have a sample rating with no ratings behind it; count it as this many. */
const SEED_RATING_WEIGHT = 10;

/**
 * D-12: the tourist rates a completed trip, once. The driver's average updates.
 * Tips are cash only (no online money to drivers beyond the fee share).
 */
export const create = mutation({
  args: { bookingId: v.id("bookings"), rating: v.number(), comment: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:review");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || booking.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    if (booking.status !== "completed" || !booking.driverId) throw new ConvexError({ code: "cannot_rate", status: booking.status });
    if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) throw new ConvexError({ code: "invalid_rating" });
    const comment = args.comment.trim();
    if (comment.length > 500) throw new ConvexError({ code: "comment_too_long" });

    const existing = await ctx.db.query("reviews").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).first();
    if (existing) throw new ConvexError({ code: "already_rated" });

    await ctx.db.insert("reviews", { tenantId: booking.tenantId, bookingId: booking._id, touristId: me._id, driverId: booking.driverId, rating: args.rating, comment });

    const driver = await ctx.db.get("drivers", booking.driverId);
    if (driver) {
      const count = driver.ratingCount ?? SEED_RATING_WEIGHT;
      // Stored unrounded: rounding every write would freeze the average (4.8 + a 5 -> 4.8 again).
      // Screens round for display.
      const rating = (driver.rating * count + args.rating) / (count + 1);
      await ctx.db.patch("drivers", driver._id, { rating, ratingCount: count + 1 });
    }
    return null;
  },
});

/** The caller's review of a booking, if any (to show "Rated" instead of the rating form). */
export const forBooking = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:review");
    const review = await ctx.db.query("reviews").withIndex("by_bookingId", (q) => q.eq("bookingId", args.bookingId)).first();
    if (!review || review.touristId !== me._id) return null;
    return { rating: review.rating, comment: review.comment };
  },
});
