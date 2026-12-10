import { formatPeso } from "@kadao/core";

import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { addNotification } from "./notifications";

/** A resort's guest pick-up was cancelled: the resort is told and can ask for another one. */
export async function pickupCancelled(ctx: MutationCtx, booking: Doc<"bookings">) {
  if (!booking.requestedByResortId) return;
  const stay = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", booking.touristId)).order("desc")
    .filter((q) => q.eq(q.field("pickupBookingId"), booking._id)).first();
  if (stay) await ctx.db.patch("resortBookings", stay._id, { pickupBookingId: null });
  const resort = await ctx.db.get("resorts", booking.requestedByResortId);
  if (!resort?.ownerId) return;
  await addNotification(ctx, {
    tenantId: booking.tenantId, profileId: resort.ownerId, type: "system", title: "Guest pick-up cancelled",
    body: `Pick-up ${booking.tripCode} was cancelled before a driver picked up your guest. You are not charged. You can ask for another pick-up.`,
    bookingId: null, read: false,
  });
}

/**
 * A pick-up a resort booked for its guest (resorts.requestPickup) is paid by the resort: once it is
 * earned (completed, or the guest did not show) the full price is added to what the resort owes
 * Kadao. It is taken out of the resort's next payout, or the resort pays Kadao directly and an admin
 * records it (payouts.recordDirectPayment). A pick-up cancelled before that costs the resort nothing.
 */
export async function chargeResortForPickup(ctx: MutationCtx, booking: Doc<"bookings">) {
  if (!booking.requestedByResortId) return;
  const already = await ctx.db.query("businessDeductions").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).first();
  if (already) return;
  const resort = await ctx.db.get("resorts", booking.requestedByResortId);
  if (!resort) return;
  await ctx.db.insert("businessDeductions", {
    tenantId: booking.tenantId,
    business: { kind: "resort", id: resort._id },
    bookingId: booking._id,
    amount: booking.quote.total,
    reason: `Guest pick-up ${booking.tripCode}${booking.status === "no_show" ? " (guest did not show)" : ""}`,
    status: "pending",
  });
  if (resort.ownerId) {
    await addNotification(ctx, {
      tenantId: booking.tenantId, profileId: resort.ownerId, type: "system", title: "Guest pick-up charged",
      body: `${formatPeso(booking.quote.total)} for pick-up ${booking.tripCode} was added to your Kadao statement. It is taken from your next payout, or you can pay Kadao directly.`,
      bookingId: null, read: false,
    });
  }
}
