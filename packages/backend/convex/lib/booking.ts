import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { appendCredit } from "./ledger";

export async function notify(ctx: MutationCtx, booking: Doc<"bookings">, title: string, body: string) {
  await ctx.db.insert("notifications", {
    tenantId: booking.tenantId,
    profileId: booking.touristId,
    type: "booking",
    title,
    body,
    bookingId: booking._id,
    read: false,
  });
}

/** Return what the tourist paid online for this booking (fee + credit used) as in-app credit. */
export async function refundToCredit(ctx: MutationCtx, booking: Doc<"bookings">): Promise<number> {
  const payment = await ctx.db
    .query("payments")
    .withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id))
    .filter((q) => q.eq(q.field("status"), "paid"))
    .first();
  // A fee the resort paid for its guest's pick-up is not the tourist's money.
  const credited = payment && payment.method !== "resort" ? payment.amount + payment.creditApplied : 0;
  if (credited > 0) {
    await appendCredit(ctx, {
      tenantId: booking.tenantId,
      profileId: booking.touristId,
      kind: "credit_cancellation",
      amount: credited,
      ref: booking._id,
    });
  }
  return credited;
}

/**
 * The way back of a two-way ride goes with the way there: when the outbound is cancelled (by the
 * tourist, or because no driver took it), a way back that has not started is cancelled too and its
 * paid fee returned as credit. Returns the credit given back.
 */
export async function cancelReturnLeg(ctx: MutationCtx, outbound: Doc<"bookings">): Promise<number> {
  const leg = await ctx.db.query("bookings").withIndex("by_returnOf", (q) => q.eq("returnOf", outbound._id)).first();
  if (!leg || !(leg.status === "pending_payment" || (leg.status === "offering" && leg.dispatchScheduled))) return 0;
  await ctx.db.patch("bookings", leg._id, { status: "cancelled" });
  return leg.status === "offering" ? await refundToCredit(ctx, leg) : 0;
}

/** Withdraw any open offer for a booking (e.g. it was cancelled). */
export async function withdrawOffers(ctx: MutationCtx, booking: Doc<"bookings">) {
  for await (const offer of ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id))) {
    if (offer.response === null) await ctx.db.patch("offers", offer._id, { response: "expired" });
  }
}
