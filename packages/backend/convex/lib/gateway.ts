import { formatPesoExact, splitCheckout } from "@kadao/core";
import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import { env, type MutationCtx } from "../_generated/server";
import { appendCredit, spendableCredit } from "./ledger";
import { manualReference, oweRefund } from "./refundTransfer";

/**
 * Mock payment gateway with marketplace split payments (demo). The business share is held by the
 * gateway (never by Kadao), then released to the business's payout account or refunded to the
 * customer's original method. Kadao keeps only its fee; Kadao credit can pay only that fee.
 *
 * A real PayMongo or Xendit adapter replaces the bodies of these three functions (charge with
 * split + hold, release, refund); callers do not change. See "Money flow" in the Phase 2 roadmap.
 */

export type GatewayMethod = "gcash" | "maya" | "card";
type Subject = Doc<"gatewayCharges">["subject"];
type Business = Doc<"gatewayCharges">["business"];

/** Simulated GCash/Maya/card charges run only on the demo deployment or a local backend. */
export function demoPaymentsEnabled() {
  return env.DEMO_MODE === "true" || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL ?? "");
}

/** A confirmed QR payment: what the customer sent and the wallet's reference number. */
export type ManualCharge = { amount: number; reference: string };

/**
 * The customer sent `amount` by QR. If their credit changed since, the amount due now differs and the
 * payment cannot be matched: the admin rejects it and the customer pays again.
 */
export function assertManualAmount(manual: ManualCharge, due: number) {
  if (manual.amount !== due) throw new ConvexError({ code: "manual_payment_amount_changed", due, sent: manual.amount });
}

export async function chargeWithSplit(ctx: MutationCtx, input: {
  tenantId: Id<"tenants">;
  profileId: Id<"profiles">;
  subject: Subject;
  business: Business;
  method: GatewayMethod;
  businessShare: number;
  kadaoFee: number;
  code: string;
  simulateFailure?: boolean;
  /** A QR payment an admin confirmed (manualPayments.ts): the money already reached Kadao's wallet. */
  manual?: ManualCharge;
}) {
  const credit = await spendableCredit(ctx, input.profileId);
  const { creditApplied, charged } = splitCheckout({ businessShare: input.businessShare, kadaoFee: input.kadaoFee, credit });
  if (input.manual) assertManualAmount(input.manual, charged);
  else if (charged > 0 && !demoPaymentsEnabled()) throw new ConvexError({ code: "payment_provider_unavailable" });
  if (input.simulateFailure && !input.manual) return { status: "failed" as const };
  if (creditApplied > 0) {
    await appendCredit(ctx, { tenantId: input.tenantId, profileId: input.profileId, kind: "debit_checkout", amount: creditApplied, ref: input.subject.id });
  }
  const reference = input.manual ? manualReference(input.method, input.manual) : `DEMO-${input.method.toUpperCase()}-${input.code}`;
  const chargeId = await ctx.db.insert("gatewayCharges", {
    tenantId: input.tenantId, profileId: input.profileId, subject: input.subject, business: input.business, method: input.method,
    charged, creditApplied, businessShare: input.businessShare, kadaoFee: input.kadaoFee, status: "held", refunded: 0, reference,
  });
  return { status: "paid" as const, chargeId, reference, charged, creditApplied };
}

const SUBJECT_LABEL = { stay: "Stay deposit refunded", restaurantOrder: "Restaurant order refunded", event: "Event deposit refunded", guide: "Guide fee refunded" } as const;

/** The part of a charge going back to the customer's wallet (a QR payment is sent back by staff). */
const sendBack = (ctx: MutationCtx, charge: Doc<"gatewayCharges">, amount: number) => oweRefund(ctx, {
  tenantId: charge.tenantId, profileId: charge.profileId, method: charge.method, amount, paidReference: charge.reference, reason: SUBJECT_LABEL[charge.subject.kind],
});

async function heldCharge(ctx: MutationCtx, chargeId: Id<"gatewayCharges">) {
  const charge = await ctx.db.get("gatewayCharges", chargeId);
  if (!charge) throw new ConvexError({ code: "payment_not_found" });
  return charge;
}

/** The order was served (or the customer did not show): the business share goes to the business. */
export async function releaseToBusiness(ctx: MutationCtx, chargeId: Id<"gatewayCharges">) {
  const charge = await heldCharge(ctx, chargeId);
  if (charge.status === "held") await ctx.db.patch("gatewayCharges", charge._id, { status: "released" });
}

/**
 * Full refund of a held charge: the charged amount back to the customer's original method (a QR
 * payment becomes a transfer for staff to send) and any credit used back as credit. Returns what went back where.
 */
export async function refundInFull(ctx: MutationCtx, chargeId: Id<"gatewayCharges">) {
  const charge = await heldCharge(ctx, chargeId);
  if (charge.status !== "held") throw new ConvexError({ code: "payment_not_refundable" });
  await ctx.db.patch("gatewayCharges", charge._id, { status: "refunded", refunded: charge.charged });
  await sendBack(ctx, charge, charge.charged);
  if (charge.creditApplied > 0) {
    await appendCredit(ctx, { tenantId: charge.tenantId, profileId: charge.profileId, kind: "credit_cancellation", amount: charge.creditApplied, ref: charge.subject.id });
  }
  return { toMethod: charge.charged, toCredit: charge.creditApplied, method: charge.method };
}

/**
 * Partial refund of a held charge (Q22 stay deposits): `amount` of the business share goes back to the
 * customer's original method, the rest is released to the business, and Kadao keeps its fee.
 */
export async function refundPart(ctx: MutationCtx, chargeId: Id<"gatewayCharges">, amount: number) {
  const charge = await heldCharge(ctx, chargeId);
  if (charge.status !== "held") throw new ConvexError({ code: "payment_not_refundable" });
  // Credit only ever pays Kadao's fee, so the business share was all paid by the method.
  if (!Number.isInteger(amount) || amount <= 0 || amount >= charge.businessShare) throw new ConvexError({ code: "invalid_refund_amount" });
  await ctx.db.patch("gatewayCharges", charge._id, { status: "released", refunded: amount });
  await sendBack(ctx, charge, amount);
  return { toMethod: amount, toBusiness: charge.businessShare - amount, method: charge.method };
}

/**
 * P2-14: refund part of a business share that was already released (a served order). The amount
 * goes back to the customer's original method; the business owes it back, recorded as a deduction
 * from its next payout. Never more than the share minus what was refunded before.
 */
export async function refundAfterRelease(ctx: MutationCtx, chargeId: Id<"gatewayCharges">, amount: number, deduction: { claimId?: Id<"restaurantClaims">; reason: string }) {
  const charge = await heldCharge(ctx, chargeId);
  if (charge.status !== "released") throw new ConvexError({ code: "payment_not_refundable" });
  // A guide fee has no business share, so nothing was released to take back.
  const business = charge.business;
  if (business.kind === "guide") throw new ConvexError({ code: "payment_not_refundable" });
  if (!Number.isInteger(amount) || amount < 1 || amount > charge.businessShare - charge.refunded) throw new ConvexError({ code: "invalid_refund_amount" });
  await ctx.db.patch("gatewayCharges", charge._id, { refunded: charge.refunded + amount });
  await sendBack(ctx, charge, amount);
  await ctx.db.insert("businessDeductions", { tenantId: charge.tenantId, business, chargeId: charge._id, ...(deduction.claimId ? { claimId: deduction.claimId } : {}), amount, reason: deduction.reason, status: "pending" });
  return { toMethod: amount, method: charge.method };
}

export const METHOD_LABEL: Record<GatewayMethod, string> = { gcash: "GCash", maya: "Maya", card: "card" };

/** What the customer reads after a full refund. */
export const refundSentence = (refund: { toMethod: number; toCredit: number; method: GatewayMethod }) =>
  `You get back everything you paid: ${[
    refund.toMethod > 0 ? `${formatPesoExact(refund.toMethod)} to your ${METHOD_LABEL[refund.method]}` : "",
    refund.toCredit > 0 ? `${formatPesoExact(refund.toCredit)} as Kadao credit` : "",
  ].filter(Boolean).join(" and ")}.`;
