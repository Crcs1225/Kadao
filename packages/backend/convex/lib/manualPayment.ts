import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

type SubjectId = Id<"bookings"> | Id<"resortBookings"> | Id<"restaurantOrders"> | Id<"restaurantEvents"> | Id<"guideBookings">;

/**
 * A QR payment the customer sent that an admin has not checked yet. While one waits, the booking is
 * not expired or cleaned up: the customer paid in time and must not lose it to the admin's delay.
 */
export async function manualPaymentWaiting(ctx: QueryCtx, subjectId: SubjectId) {
  const row = await ctx.db.query("manualPayments")
    .withIndex("by_subjectId", (q) => q.eq("subject.id", subjectId))
    .order("desc")
    .first();
  return row?.status === "submitted" ? row : null;
}
