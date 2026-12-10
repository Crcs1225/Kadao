import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { formatPeso } from "@kadao/core";

import { appendCredit } from "./ledger";
import { addNotification } from "./notifications";
import { oweRefund } from "./refundTransfer";

export async function notify(ctx: MutationCtx, booking: Doc<"bookings">, title: string, body: string) {
  await addNotification(ctx, {
    tenantId: booking.tenantId,
    profileId: booking.touristId,
    type: "booking",
    title,
    body,
    bookingId: booking._id,
    read: false,
  });
}

export type RefundTo = "method" | "credit";
export type RideRefund = { toMethod: number; toCredit: number; method: "gcash" | "maya" | null };
export const NO_REFUND: RideRefund = { toMethod: 0, toCredit: 0, method: null };

export const addRefunds = (a: RideRefund, b: RideRefund): RideRefund =>
  ({ toMethod: a.toMethod + b.toMethod, toCredit: a.toCredit + b.toCredit, method: a.method ?? b.method });

/** "₱20.00 goes back to your GCash and ₱5.00 to your Kadao credit." (empty when nothing goes back) */
export function refundSentence(r: RideRefund): string {
  const method = r.toMethod > 0 ? `${formatPeso(r.toMethod)} goes back to your ${r.method === "maya" ? "Maya" : "GCash"}` : "";
  const credit = r.toCredit > 0 ? `${formatPeso(r.toCredit)} ${method ? "to" : "goes back to"} your Kadao credit` : "";
  const both = [method, credit].filter(Boolean).join(" and ");
  return both ? `${both}.` : "";
}

/**
 * Give back what the tourist paid online for a cancelled booking (decided 2026-12-06): the part paid by
 * GCash or Maya goes back to that method (a QR payment: a transfer for staff to send), the part paid with
 * credit goes back as credit. The tourist may ask for credit instead (`prefer: "credit"`). A fee a resort
 * paid for its guest is not the tourist's money and is not refunded. Runs once per payment.
 */
export async function refundRide(ctx: MutationCtx, booking: Doc<"bookings">, prefer: RefundTo = "method", keep = 0): Promise<RideRefund> {
  const payment = await ctx.db
    .query("payments")
    .withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id))
    .filter((q) => q.eq(q.field("status"), "paid"))
    .first();
  if (!payment || payment.method === "resort" || payment.refund) return NO_REFUND;
  // `keep` (a late cancellation) comes out of the money paid by GCash or Maya first, then the credit used.
  const paidByMethod = payment.method === "gcash" || payment.method === "maya" ? payment.amount : 0;
  const byMethod = Math.max(0, paidByMethod - keep);
  const creditBack = Math.max(0, payment.creditApplied - Math.max(0, keep - paidByMethod));
  const toMethod = prefer === "credit" ? 0 : byMethod;
  const toCredit = creditBack + (byMethod - toMethod);
  if (toCredit > 0) {
    await appendCredit(ctx, { tenantId: booking.tenantId, profileId: booking.touristId, kind: "credit_cancellation", amount: toCredit, ref: booking._id });
  }
  await ctx.db.patch("payments", payment._id, { refund: { toMethod, toCredit, at: Date.now() } });
  await oweRefund(ctx, {
    tenantId: booking.tenantId, profileId: booking.touristId, method: payment.method, amount: toMethod, paidReference: payment.reference,
    reason: `${booking.kind === "tour" ? "Tour" : "Ride"} ${booking.tripCode} cancelled`,
  });
  return { toMethod, toCredit, method: toMethod > 0 ? (payment.method as "gcash" | "maya") : null };
}

/**
 * The way back of a two-way ride goes with the way there: when the outbound is cancelled (by the
 * tourist, or because no driver took it), a way back that has not started is cancelled too and its
 * paid fee given back (see refundRide). Returns what went back where.
 */
export async function cancelReturnLeg(ctx: MutationCtx, outbound: Doc<"bookings">, prefer: RefundTo = "method"): Promise<RideRefund> {
  const leg = await ctx.db.query("bookings").withIndex("by_returnOf", (q) => q.eq("returnOf", outbound._id)).first();
  if (!leg || !(leg.status === "pending_payment" || (leg.status === "offering" && leg.dispatchScheduled))) return NO_REFUND;
  await ctx.db.patch("bookings", leg._id, { status: "cancelled" });
  return leg.status === "offering" ? await refundRide(ctx, leg, prefer) : NO_REFUND;
}

/** Withdraw any open offer for a booking (e.g. it was cancelled). */
export async function withdrawOffers(ctx: MutationCtx, booking: Doc<"bookings">) {
  for await (const offer of ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id))) {
    if (offer.response === null) await ctx.db.patch("offers", offer._id, { response: "expired" });
  }
}

/** Confirmed tour overtime and charter extras: cash to the driver. */
export const confirmedExtras = (b: Pick<Doc<"bookings">, "overtime" | "extras">) =>
  (b.overtime?.status === "confirmed" ? b.overtime.amount : 0) + (b.extras?.status === "confirmed" ? b.extras.amount : 0);
