import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { METHOD_LABEL, refundInFull, refundPart } from "./lib/gateway";
import { idempotentMutation } from "./lib/idempotency";
import { addNotification, notifyBooking } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { dayRange, formatPesoExact } from "@kadao/core";
import { requireInTown } from "./lib/town";
import { withdrawOffers } from "./lib/booking";
import { dispatchWaiting, notifyDriver } from "./lib/dispatch";
import { pickupCancelled } from "./lib/resortPickup";

/**
 * Q22 (decided 2026-11-30): a paid stay deposit goes back to the guest only when the guest asks
 * and the Kadao admin approves, after checking with the place. The deposit is held by the gateway
 * until the stay is completed (resorts.payStayDeposit), so an approved refund is either the whole
 * charge (deposit and Kadao's fee) back to the guest's original method, with any credit used back as
 * credit, or part of the deposit (the rest goes to the place, Kadao keeps its fee).
 * While a request is open, the place cannot complete the stay and the deposit is not released.
 */


function cleanText(text: string, code: string, min: number, max: number) {
  const t = text.trim();
  if (t.length < min || t.length > max) throw new ConvexError({ code });
  return t;
}

/** The open (undecided) refund request of a stay, if any. */
export async function openStayRefund(ctx: QueryCtx, stayId: Id<"resortBookings">) {
  const rows = await ctx.db.query("stayRefundRequests").withIndex("by_stayId", (q) => q.eq("stayId", stayId)).order("desc").take(10);
  return rows.find((r) => r.status === "requested") ?? null;
}

/** The latest refund request of a stay, for the guest's stay page. */
export async function latestStayRefund(ctx: QueryCtx, stayId: Id<"resortBookings">) {
  const r = await ctx.db.query("stayRefundRequests").withIndex("by_stayId", (q) => q.eq("stayId", stayId)).order("desc").first();
  return r ? { status: r.status, reason: r.reason, note: r.note ?? null, amount: r.amount ?? null, at: r._creationTime } : null;
}

/** The guest asks for the paid deposit back, with a reason. One open request per stay. */
export const request = idempotentMutation("stayRefunds.request", {
  permission: "booking:create",
  args: { resortBookingId: v.id("resortBookings"), reason: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const stay = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!stay || stay.touristId !== me._id) throw new ConvexError({ code: "stay_not_found" });
    const charge = stay.chargeId ? await ctx.db.get("gatewayCharges", stay.chargeId) : null;
    // Only a deposit the gateway still holds can go back (not once the stay is completed and released).
    if (stay.status !== "confirmed" || stay.completedAt !== undefined || !charge || charge.status !== "held") throw new ConvexError({ code: "stay_refund_unavailable" });
    if (await openStayRefund(ctx, stay._id)) throw new ConvexError({ code: "stay_refund_open" });
    const reason = cleanText(args.reason, "invalid_refund_reason", 10, 500);
    const id = await ctx.db.insert("stayRefundRequests", { tenantId: stay.tenantId, stayId: stay._id, resortId: stay.resortId, touristId: me._id, reason, status: "requested" });
    const resort = await ctx.db.get("resorts", stay.resortId);
    await notifyBooking(ctx, stay.tenantId, resort?.ownerId, "Guest asked for a refund", `The guest for ${dayRange(stay.checkIn, stay.checkOut)} asked for the deposit back. Kadao will contact you before deciding.`);
    await notifyActiveRoles(ctx, stay.tenantId, ["admin", "super_admin"], "Stay refund to decide", `${me.name} asked for the deposit back for ${resort?.name ?? "a stay"}, ${dayRange(stay.checkIn, stay.checkOut)}. See Refunds.`);
    await audit(ctx, { tenantId: stay.tenantId, actorId: me._id, action: "stay_refund.requested", entity: "stayRefundRequests", entityId: id, detail: reason });
    return id;
  },
});

async function presentRequest(ctx: QueryCtx, r: Doc<"stayRefundRequests">) {
  const [stay, resort, guest] = await Promise.all([ctx.db.get("resortBookings", r.stayId), ctx.db.get("resorts", r.resortId), ctx.db.get("profiles", r.touristId)]);
  const charge = stay?.chargeId ? await ctx.db.get("gatewayCharges", stay.chargeId) : null;
  const owner = resort?.ownerId ? await ctx.db.get("profiles", resort.ownerId) : null;
  return {
    _id: r._id, _creationTime: r._creationTime, status: r.status, reason: r.reason, note: r.note ?? null, decidedAt: r.decidedAt ?? null, amount: r.amount ?? null,
    guest: { name: guest?.name ?? "Deleted account", phone: guest?.phone ?? null, email: guest && guest.username.includes("@") ? guest.username : null },
    place: { name: resort?.name ?? "Stay", phone: owner?.phone ?? null },
    // The place scanned the guest in: the stay happened (decided 2026-12-20: refused unless the guest shows a real problem).
    stay: stay ? { checkIn: stay.checkIn, checkOut: stay.checkOut, guests: stay.guests ?? null, stayTotal: stay.stayQuote?.stayTotal ?? null, checkedInAt: stay.checkedInAt ?? null } : null,
    payment: charge ? { method: charge.method, reference: charge.reference, charged: charge.charged, creditApplied: charge.creditApplied, deposit: charge.businessShare, fee: charge.kadaoFee, status: charge.status } : null,
  };
}

/** Admin queue: open requests first (oldest first), or decided ones (newest first). */
export const queue = query({
  args: { status: v.union(v.literal("requested"), v.literal("approved"), v.literal("rejected")) },
  handler: async (ctx, { status }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const rows = await ctx.db.query("stayRefundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      .order(status === "requested" ? "asc" : "desc").take(100);
    return await Promise.all(rows.map((r) => presentRequest(ctx, r)));
  },
});

/** Decided stay refunds (approved or rejected), newest first. */
export const decidedPage = query({
  args: { status: v.union(v.literal("approved"), v.literal("rejected")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const result = await ctx.db.query("stayRefundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25) });
    return { ...result, page: await Promise.all(result.page.map((r) => presentRequest(ctx, r))) };
  },
});

async function openRequest(ctx: MutationCtx, requestId: Id<"stayRefundRequests">) {
  const me = await requirePermission(ctx, "dispute:resolve");
  const r = await ctx.db.get("stayRefundRequests", requestId);
  requireInTown(r, me, "request_not_found");
  if (r.status !== "requested") throw new ConvexError({ code: "refund_not_open" });
  if (r.touristId === me._id || (await ctx.db.get("resorts", r.resortId))?.ownerId === me._id) throw new ConvexError({ code: "own_payment" });
  const stay = (await ctx.db.get("resortBookings", r.stayId))!;
  return { me, r, stay };
}

/** The guest is not coming: the pick-up the place booked for them is called off, unless they are already on the way. */
async function cancelStayPickup(ctx: MutationCtx, stay: Doc<"resortBookings">) {
  const booking = stay.pickupBookingId ? await ctx.db.get("bookings", stay.pickupBookingId) : null;
  if (!booking || (booking.status !== "offering" && booking.status !== "accepted")) return;
  const driver = booking.driverId ? await ctx.db.get("drivers", booking.driverId) : null;
  await ctx.db.patch("bookings", booking._id, { status: "cancelled", driverId: null });
  await withdrawOffers(ctx, booking);
  const location = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).unique();
  if (location) await ctx.db.delete("liveTripLocations", location._id);
  await pickupCancelled(ctx, booking, { stayCancelled: true });
  if (driver) await notifyDriver(ctx, driver, "Trip cancelled", `Pick-up ${booking.tripCode} was cancelled: the guest's stay was cancelled. Go online again for your next trip.`, booking._id);
  await dispatchWaiting(ctx, booking.terminalId);
}

/**
 * Approve: the stay is cancelled and the room freed. Without `amount`, the whole charge goes back
 * (deposit and Kadao's fee). With `amount` (part of the deposit, in centavos), only that goes back
 * to the guest's method, the rest of the deposit goes to the place and Kadao keeps its fee.
 */
export const approve = idempotentMutation("stayRefunds.approve", {
  permission: "dispute:resolve",
  args: { requestId: v.id("stayRefundRequests"), note: v.string(), amount: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { me, r, stay } = await openRequest(ctx, args.requestId);
    const note = cleanText(args.note, "invalid_decision_note", 3, 500);
    if (!stay.chargeId) throw new ConvexError({ code: "payment_not_found" });
    const resort = await ctx.db.get("resorts", r.resortId);
    const when = dayRange(stay.checkIn, stay.checkOut);
    let total: number;
    if (args.amount === undefined) {
      const refund = await refundInFull(ctx, stay.chargeId);
      total = refund.toMethod + refund.toCredit;
      const back = `${formatPesoExact(refund.toMethod)} back to your ${METHOD_LABEL[refund.method]}${refund.toCredit ? ` and ${formatPesoExact(refund.toCredit)} as Kadao credit` : ""}`;
      await notifyBooking(ctx, r.tenantId, r.touristId, "Refund approved", `Your stay ${when} is cancelled: ${back}. ${note}`);
      await notifyBooking(ctx, r.tenantId, resort?.ownerId, "Stay refunded and cancelled", `Kadao refunded the guest's deposit for ${when}; the room is free again. ${note}`);
      await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "stay_refund.approved", entity: "stayRefundRequests", entityId: r._id, detail: `${refund.toMethod} to ${refund.method}, ${refund.toCredit} to credit. ${note}` });
    } else {
      const refund = await refundPart(ctx, stay.chargeId, args.amount);
      total = refund.toMethod;
      await notifyBooking(ctx, r.tenantId, r.touristId, "Part of your deposit refunded", `Your stay ${when} is cancelled: ${formatPesoExact(refund.toMethod)} back to your ${METHOD_LABEL[refund.method]}. ${note}`);
      await notifyBooking(ctx, r.tenantId, resort?.ownerId, "Stay cancelled, part of the deposit kept", `The stay ${when} is cancelled; the room is free again. ${formatPesoExact(refund.toBusiness)} of the deposit is yours and ${formatPesoExact(refund.toMethod)} went back to the guest. ${note}`);
      await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "stay_refund.approved_partial", entity: "stayRefundRequests", entityId: r._id, detail: `${refund.toMethod} to ${refund.method}, ${refund.toBusiness} to the place. ${note}` });
    }
    await ctx.db.patch("stayRefundRequests", r._id, { status: "approved", decidedBy: me._id, decidedAt: Date.now(), note, amount: total });
    await cancelStayPickup(ctx, stay);
    await ctx.db.patch("resortBookings", stay._id, { status: "cancelled" });
    return null;
  },
});

/** Reject with a reason shown to the guest. The deposit stays held for the place; the stay goes ahead. */
export const reject = mutation({
  args: { requestId: v.id("stayRefundRequests"), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, r, stay } = await openRequest(ctx, args.requestId);
    const note = cleanText(args.note, "invalid_reason", 3, 500);
    await ctx.db.patch("stayRefundRequests", r._id, { status: "rejected", decidedBy: me._id, decidedAt: Date.now(), note });
    await notifyBooking(ctx, r.tenantId, r.touristId, "Refund not approved", `Your stay ${dayRange(stay.checkIn, stay.checkOut)} stays booked: ${note}`);
    const resort = await ctx.db.get("resorts", r.resortId);
    await notifyBooking(ctx, r.tenantId, resort?.ownerId, "Refund request closed", `The guest's refund request for ${dayRange(stay.checkIn, stay.checkOut)} was not approved. The stay goes ahead.`);
    await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "stay_refund.rejected", entity: "stayRefundRequests", entityId: r._id, detail: note });
    return null;
  },
});
