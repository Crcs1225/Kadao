import { clockLabel, dayText, formatPesoExact, guideFeeComesBack, manilaInstant, needsCheckInScan } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { chargeWithSplit, refundInFull, refundSentence, releaseToBusiness, type GatewayMethod, type ManualCharge } from "./lib/gateway";
import { idempotentMutation } from "./lib/idempotency";
import { payDeadlinePassed } from "./lib/deadlines";
import { notifyBooking } from "./lib/notifications";
import { settingsInForce } from "./lib/tenant";

/**
 * Kadao's fee on a guided tour (decided 2026-12-11): once the guide accepts, the tourist pays it online within the
 * town's time to pay, or the tour is cancelled and the day freed. The guide is still paid in cash on the day. Cancelling
 * 24 hours or more before the tour gives the fee back; later, or a no-show, Kadao keeps it. A guide who cancels gives it back.
 */

const DAY = 86_400_000;
const startOf = (b: Doc<"guideBookings">) => manilaInstant(b.date, b.startTime);

/** The fee waits for payment: accepted, with a fee, not paid, and still in time. */
export const feeDue = (b: Doc<"guideBookings">, now: number) => feeUnpaid(b) && b.payBy !== undefined && now < b.payBy;

/** The tour is not confirmed yet: also while a QR payment is checked after `payBy`, when it can no longer be paid. */
export const feeUnpaid = (b: Doc<"guideBookings">) => b.status === "accepted" && (b.fee ?? 0) > 0 && !b.chargeId;

/** What the tourist's pages show about the fee. */
export const feeView = (b: Doc<"guideBookings">, now: number) => ({ fee: b.fee ?? 0, feePaid: Boolean(b.chargeId), feeUnpaid: feeUnpaid(b), feeDue: feeDue(b, now), payBy: b.payBy ?? null });

/** Checks the fee can be paid now; returns the guide and the amount. */
export async function guidePayable(ctx: QueryCtx, b: Doc<"guideBookings">, opts: { submittedInTime?: boolean } = {}) {
  if (b.chargeId) throw new ConvexError({ code: "already_paid" });
  if (b.status !== "accepted" || !b.fee) throw new ConvexError({ code: "deposit_not_due" });
  if (!opts.submittedInTime && (b.payBy === undefined || Date.now() >= b.payBy)) throw new ConvexError({ code: "deposit_window_closed" });
  const guide = await ctx.db.get("guides", b.guideId);
  if (!guide) throw new ConvexError({ code: "guide_not_found" });
  return { guide, kadaoFee: b.fee };
}

/** Pays the fee: from the demo checkout, or when an admin confirms the tourist's QR payment. */
export async function payGuideFee(ctx: MutationCtx, me: Doc<"profiles">, b: Doc<"guideBookings">, args: { method: GatewayMethod; simulateFailure?: boolean; manual?: ManualCharge }) {
  const { guide, kadaoFee } = await guidePayable(ctx, b, { submittedInTime: args.manual !== undefined });
  const result = await chargeWithSplit(ctx, {
    tenantId: b.tenantId, profileId: me._id, subject: { kind: "guide", id: b._id }, business: { kind: "guide", id: guide._id },
    method: args.method, businessShare: 0, kadaoFee, code: b._id.slice(-6).toUpperCase(), simulateFailure: args.simulateFailure, manual: args.manual,
  });
  if (result.status === "failed") return { status: "failed" as const };
  await ctx.db.patch("guideBookings", b._id, { chargeId: result.chargeId });
  // Kept by Kadao once the tour is done; if nobody closes it, two days after its start.
  await ctx.scheduler.runAt(startOf(b) + 2 * DAY, internal.guideFees.settle, { guideBookingId: b._id });
  await notifyBooking(ctx, b.tenantId, guide.profileId, "Tour confirmed", `The tourist paid Kadao's fee for ${dayText(b.date)} at ${clockLabel(b.startTime)}. Collect your price in cash on the day.`);
  return { status: "paid" as const, reference: result.reference, charged: result.charged, creditApplied: result.creditApplied };
}

/** A guided tour of the signed-in tourist, for the checkout. */
export const get = query({
  args: { guideBookingId: v.id("guideBookings") },
  handler: async (ctx, { guideBookingId }) => {
    const me = await requirePermission(ctx, "booking:create");
    const b = await ctx.db.get("guideBookings", guideBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    const guide = await ctx.db.get("guides", b.guideId);
    const person = guide ? await ctx.db.get("profiles", guide.profileId) : null;
    return { _id: b._id, guideName: person?.name ?? "Your guide", date: b.date, startTime: b.startTime, groupSize: b.groupSize, quote: b.quote, status: b.status, ...feeView(b, Date.now()) };
  },
});

export const pay = idempotentMutation("guideFees.pay", {
  permission: "booking:create",
  args: { guideBookingId: v.id("guideBookings"), method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("card")), simulateFailure: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const b = await ctx.db.get("guideBookings", args.guideBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    return await payGuideFee(ctx, me, b, args);
  },
});

/** Not paid in time: the tour is cancelled and the guide's day is free again. A QR payment being checked waits. */
export const expireUnpaid = internalMutation({
  args: { guideBookingId: v.id("guideBookings") },
  returns: v.null(),
  handler: async (ctx, { guideBookingId }) => {
    const b = await ctx.db.get("guideBookings", guideBookingId);
    if (!b || b.status !== "accepted" || b.chargeId || !b.fee) return null;
    if (!(await payDeadlinePassed(ctx, b._id, b.payBy, (at) => ctx.scheduler.runAt(at, internal.guideFees.expireUnpaid, { guideBookingId })))) return null;
    await ctx.db.patch("guideBookings", b._id, { status: "cancelled", closed: { by: "no_payment" } });
    const guide = await ctx.db.get("guides", b.guideId);
    await notifyBooking(ctx, b.tenantId, b.touristId, "Tour cancelled: fee not paid", `Kadao's fee for ${dayText(b.date)} was not paid in time, so the tour was cancelled. You can ask again.`);
    if (guide) await notifyBooking(ctx, b.tenantId, guide.profileId, "Tour cancelled", `The tourist did not pay Kadao's fee for ${dayText(b.date)} in time. Your day is free again.`);
    return null;
  },
});

/** The tour happened (or the tourist did not come): Kadao keeps its fee. */
export const settle = internalMutation({
  args: { guideBookingId: v.id("guideBookings") },
  returns: v.null(),
  handler: async (ctx, { guideBookingId }) => {
    const b = await ctx.db.get("guideBookings", guideBookingId);
    // Never scanned in: the fee waits for the admin, who may have to send it back (checkIns.closeUnscannedTour).
    if (b?.status === "accepted" && b.checkedInAt === undefined && needsCheckInScan(b.date)) return null;
    if (b?.chargeId && (b.status === "accepted" || b.status === "completed")) await releaseToBusiness(ctx, b.chargeId);
    return null;
  },
});

/** When the tour ends early: who cancelled, and when. Returns what the tourist reads about the fee ("" without one). */
export async function settleOnCancel(ctx: MutationCtx, b: Doc<"guideBookings">, by: "tourist" | "guide"): Promise<string> {
  if (!b.chargeId) return "";
  const charge = await ctx.db.get("gatewayCharges", b.chargeId);
  if (charge?.status !== "held") return "";
  if (by === "guide" || guideFeeComesBack(startOf(b), Date.now())) return ` ${refundSentence(await refundInFull(ctx, b.chargeId))}`;
  // Late: the fee is not refunded. The guide kept the day free, so their share of it is paid out to them (decided 2026-12-11).
  const tenant = await ctx.db.get("tenants", b.tenantId);
  const percent = tenant ? (await settingsInForce(ctx, tenant, b.date)).config.guides.lateCancelGuidePercent : 0;
  const share = Math.floor((charge.kadaoFee * percent) / 100);
  if (share > 0) await ctx.db.patch("gatewayCharges", charge._id, { businessShare: charge.businessShare + share, kadaoFee: charge.kadaoFee - share });
  await releaseToBusiness(ctx, b.chargeId);
  const guide = await ctx.db.get("guides", b.guideId);
  if (guide && share > 0) await notifyBooking(ctx, b.tenantId, guide.profileId, "Late cancellation: you get a share", `The tourist cancelled ${dayText(b.date)} less than 24 hours before. ${formatPesoExact(share)} of Kadao's fee will be paid out to you. Add your payout account under Payouts.`);
  return " The fee is not refunded: the tour was cancelled less than 24 hours before it, and it goes to the guide for the day they kept free.";
}
