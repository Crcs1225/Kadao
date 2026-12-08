import { formatPeso } from "@kadao/core";

import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { addNotification } from "./notifications";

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
