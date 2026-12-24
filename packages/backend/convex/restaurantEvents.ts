import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { clockLabel, countOf, customerMayCancel, dayText, eventDepositValid, formatPesoExact, partnerMayCancel, serviceFee, unansweredAfter } from "@kadao/core";
import { requirePermission } from "./lib/auth";
import { chargeWithSplit, METHOD_LABEL, refundInFull, releaseToBusiness, type GatewayMethod, type ManualCharge, refundSentence } from "./lib/gateway";
import { configToday, settingsInForce, requireOpenService } from "./lib/tenant";
import { localDate } from "./lib/time";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { idempotentMutation } from "./lib/idempotency";
import { addNotification, notifyBooking } from "./lib/notifications";
import { cancelReason, partnerLetDown } from "./lib/reliability";
import { requireNotMyListing } from "./lib/town";

/**
 * P2-16: event-space inquiries (birthdays, reunions, team dinners). The customer sends the date,
 * time, group size and occasion; the restaurant accepts with its terms or declines with a reason.
 *
 * Q24 (decided 2026-11-30): when accepting, the place can ask a deposit that the customer pays
 * online through the gateway split, with Kadao's booking fee on top. The deposit is held until the
 * place marks the event done (or automatically two days after it), then released to the place.
 * Cancellation rules are not set yet, so for now: before paying, either side can cancel; after
 * paying, only the place can cancel, and the customer then gets everything back.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
// How far ahead and when a held deposit is released are tenant settings (restaurants.eventMaxDaysAhead, eventSettleDays).
const MAX_OPEN_PER_RESTAURANT = 2;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function eventAt(date: string, time: string) {
  const at = Date.parse(`${date}T${time}:00+08:00`);
  if (!DATE.test(date) || !TIME.test(time) || !Number.isFinite(at) || localDate(at) !== date) throw new ConvexError({ code: "invalid_event_time" });
  return at;
}

async function paymentOf(ctx: QueryCtx, e: Doc<"restaurantEvents">) {
  const c = e.chargeId ? await ctx.db.get("gatewayCharges", e.chargeId) : null;
  return c ? { method: c.method, reference: c.reference, charged: c.charged, creditApplied: c.creditApplied, status: c.status } : null;
}

/** A request nobody answered before the date is expired, also before the job closed it. */
export const eventStatus = (e: Doc<"restaurantEvents">, today: string) =>
  e.closed || (e.status === "requested" && unansweredAfter(e.date, today)) ? ("expired" as const) : e.status;

async function present(ctx: QueryCtx, e: Doc<"restaurantEvents">, today: string) {
  const r = await ctx.db.get("restaurants", e.restaurantId);
  return {
    _id: e._id, _creationTime: e._creationTime, date: e.date, time: e.time, guests: e.guests, occasion: e.occasion, message: e.message,
    status: eventStatus(e, today), reply: e.reply ?? null,
    restaurant: { _id: e.restaurantId, name: r?.name ?? "Restaurant", address: r?.address ?? "", phone: r?.phone ?? null },
    deposit: e.deposit ?? 0, bookingFee: e.bookingFee ?? 0, completedAt: e.completedAt ?? null, cancelledBy: e.cancelledBy ?? null,
    canCancel: customerMayCancel.event({ status: e.status, paid: e.chargeId !== undefined, completed: e.completedAt !== undefined }),
    // The deposit can be paid until the day before the event.
    depositDue: e.status === "accepted" && (e.deposit ?? 0) > 0 && !e.chargeId && e.date > today,
    payment: await paymentOf(ctx, e),
  };
}

/** Ask a restaurant to host an event in its space. */
export const request = idempotentMutation("restaurantEvents.request", {
  permission: "booking:create",
  args: { restaurantId: v.id("restaurants"), date: v.string(), time: v.string(), guests: v.number(), occasion: v.string(), message: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "restaurants");
    const r = await ctx.db.get("restaurants", args.restaurantId);
    if (!r || r.tenantId !== me.tenantId || r.status !== "approved" || !r.ownerId) throw new ConvexError({ code: "restaurant_not_found" });
    requireNotMyListing(me, r.ownerId);
    const owner = await ctx.db.get("profiles", r.ownerId);
    if (!r.acceptsEvents || !owner || owner.suspended) throw new ConvexError({ code: "events_unavailable" });
    const at = eventAt(args.date, args.time);
    const now = Date.now();
    const { restaurants } = await configToday(ctx, r.tenantId);
    if (at < now + DAY_MS || at > now + restaurants.eventMaxDaysAhead * DAY_MS) throw new ConvexError({ code: "invalid_event_time" });
    const capacity = r.eventCapacity ?? 0;
    if (!Number.isInteger(args.guests) || args.guests < 2 || args.guests > capacity) throw new ConvexError({ code: "invalid_event_guests", max: capacity });
    const occasion = args.occasion.trim();
    const message = args.message.trim();
    if (occasion.length < 3 || occasion.length > 80) throw new ConvexError({ code: "invalid_occasion" });
    if (message.length > 1000) throw new ConvexError({ code: "invalid_message" });
    const open = await ctx.db.query("restaurantEvents").withIndex("by_touristId_and_restaurantId_and_status", (q) =>
      q.eq("touristId", me._id).eq("restaurantId", r._id).eq("status", "requested")).take(MAX_OPEN_PER_RESTAURANT);
    if (open.length >= MAX_OPEN_PER_RESTAURANT) throw new ConvexError({ code: "too_many_open_requests" });
    const id = await ctx.db.insert("restaurantEvents", {
      tenantId: r.tenantId, restaurantId: r._id, touristId: me._id, date: args.date, time: args.time, guests: args.guests, occasion, message, status: "requested",
    });
    const e = (await ctx.db.get("restaurantEvents", id))!;
    await notifyBooking(ctx, e.tenantId, r.ownerId, "New event inquiry", `${occasion}: ${countOf(args.guests, "guest")} on ${dayText(args.date)} at ${clockLabel(args.time)}. Answer in your restaurant dashboard.`);
    // An answer is still taken on the day itself. The morning after, not at midnight: people are told.
    await ctx.scheduler.runAt(eventAt(args.date, "08:00") + DAY_MS, internal.restaurantEvents.closeUnanswered, { eventId: id });
    return id;
  },
});

/** Nobody answered before the date passed: the customer is told, and it counts for the place as for stays and tours. */
export const closeUnanswered = internalMutation({
  args: { eventId: v.id("restaurantEvents") },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db.get("restaurantEvents", eventId);
    if (e?.status !== "requested") return null;
    await ctx.db.patch("restaurantEvents", e._id, { status: "declined", closed: { by: "no_answer" } });
    const r = await ctx.db.get("restaurants", e.restaurantId);
    const customer = { to: e.touristId, title: "The place did not answer", body: `${r?.name ?? "The place"} did not answer your event inquiry for ${dayText(e.date)}, so it was closed. You paid nothing.` };
    if (!r) await notifyBooking(ctx, e.tenantId, customer.to, customer.title, customer.body);
    else await partnerLetDown(ctx, { tenantId: e.tenantId, partner: { kind: "restaurant", id: r._id }, name: r.name, type: "no_answer", table: "restaurantEvents", booking: e._id, log: { actorId: null }, notices: [
      customer, { to: r.ownerId, title: "Event inquiry closed", body: `You did not answer the event inquiry for ${dayText(e.date)} in time.` },
    ] });
    return null;
  },
});

export const mine = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("restaurantEvents").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(50);
    return await Promise.all(rows.map((e) => present(ctx, e, today)));
  },
});

/** One of the customer's own event inquiries (its own page, linked from My bookings). */
export const get = query({
  args: { eventId: v.id("restaurantEvents"), today: v.string() },
  handler: async (ctx, { eventId, today }) => {
    const me = await requirePermission(ctx, "booking:create");
    const e = await ctx.db.get("restaurantEvents", eventId);
    if (!e || e.touristId !== me._id) throw new ConvexError({ code: "request_not_found" });
    return await present(ctx, e, today);
  },
});

/** The customer withdraws an inquiry, or cancels an accepted event (the restaurant is told). */
export const cancel = mutation({
  args: { eventId: v.id("restaurantEvents") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const e = await ctx.db.get("restaurantEvents", args.eventId);
    if (!e || e.touristId !== me._id) throw new ConvexError({ code: "request_not_found" });
    if (e.status === "cancelled") return null;
    if (!customerMayCancel.event({ status: e.status, paid: false, completed: e.completedAt !== undefined })) throw new ConvexError({ code: "cannot_cancel" });
    // A paid deposit: the customer asks the place to cancel (core cancellation.ts).
    if (e.chargeId) throw new ConvexError({ code: "event_paid_ask_place" });
    if (await manualPaymentWaiting(ctx, e._id)) throw new ConvexError({ code: "manual_payment_pending" });
    await ctx.db.patch("restaurantEvents", e._id, { status: "cancelled", cancelledBy: "customer" });
    const r = await ctx.db.get("restaurants", e.restaurantId);
    await notifyBooking(ctx, e.tenantId, r?.ownerId ?? null, "Event cancelled", `${e.occasion} on ${dayText(e.date)} at ${clockLabel(e.time)} was cancelled by the customer.`);
    return null;
  },
});

// ───────────────────────── restaurant ─────────────────────────

/** The restaurant's event inquiries by status. Customers appear by first name only. */
export const inbox = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return [];
    const rows = [];
    for (const status of ["requested", "accepted", "declined", "cancelled"] as const) {
      const docs = await ctx.db.query("restaurantEvents").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", status)).order("desc").take(50);
      for (const e of docs) {
        const guest = await ctx.db.get("profiles", e.touristId);
        rows.push({ ...(await present(ctx, e, today)), guestFirstName: guest?.name.split(" ")[0] ?? "Guest" });
      }
    }
    return rows;
  },
});

/** One page of the restaurant's event inquiries: new ones (waiting for an answer) or answered ones, newest first. */
export const inboxPage = query({
  args: { today: v.string(), open: v.boolean(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { today, open, paginationOpts }) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db.query("restaurantEvents").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id))
      .filter((q) => open ? q.eq(q.field("status"), "requested") : q.neq(q.field("status"), "requested"))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25), maximumRowsRead: 500 });
    const page = [];
    for (const e of result.page) {
      const guest = await ctx.db.get("profiles", e.touristId);
      page.push({ ...(await present(ctx, e, today)), guestFirstName: guest?.name.split(" ")[0] ?? "Guest" });
    }
    return { ...result, page };
  },
});

/** New inquiries waiting for an answer (for the button count; capped at 99+). */
export const waitingCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return 0;
    return (await ctx.db.query("restaurantEvents").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", "requested")).take(100)).length;
  },
});

/** Accept with the terms (set menu, deposit) or decline with a reason. `deposit` (centavos) is paid online. */
export const answer = mutation({
  args: { eventId: v.id("restaurantEvents"), accept: v.boolean(), reply: v.string(), deposit: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    const e = await ctx.db.get("restaurantEvents", args.eventId);
    if (!r || !e || e.restaurantId !== r._id) throw new ConvexError({ code: "request_not_found" });
    if (e.status !== "requested") throw new ConvexError({ code: "already_answered" });
    if (e.date < localDate(Date.now())) throw new ConvexError({ code: "request_expired" });
    const reply = args.reply.trim();
    if (reply.length < 3 || reply.length > 1000) throw new ConvexError({ code: "invalid_reason" });
    const deposit = args.accept ? args.deposit ?? 0 : 0;
    if (!eventDepositValid(deposit)) throw new ConvexError({ code: "invalid_event_deposit" });
    const tenant = (await ctx.db.get("tenants", r.tenantId))!;
    const bookingFee = serviceFee("event", (await settingsInForce(ctx, tenant, e.date)).config.fees, deposit);
    await ctx.db.patch("restaurantEvents", e._id, { status: args.accept ? "accepted" : "declined", reply, ...(deposit > 0 ? { deposit, bookingFee } : {}) });
    const pay = deposit > 0 ? ` Pay the ${formatPesoExact(deposit)} deposit in Kadao to hold the date.` : "";
    await notifyBooking(ctx, e.tenantId, e.touristId, args.accept ? "Event accepted" : "Event declined", `${r.name}: ${reply}${pay}`);
    return null;
  },
});

/** The customer pays the deposit (and Kadao's fee) the place asked. Held until the event is done. */
export const payDeposit = idempotentMutation("restaurantEvents.payDeposit", {
  permission: "booking:create",
  args: { eventId: v.id("restaurantEvents"), method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("card")), simulateFailure: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const e = await ctx.db.get("restaurantEvents", args.eventId);
    if (!e || e.touristId !== me._id) throw new ConvexError({ code: "request_not_found" });
    return await payEvent(ctx, me, e, args);
  },
});

/** Checks an event deposit can be paid now; returns the place and the split. */
export async function eventPayable(ctx: QueryCtx, e: Doc<"restaurantEvents">, opts: { submittedInTime?: boolean } = {}) {
  if (e.chargeId) throw new ConvexError({ code: "already_paid" });
  if (e.status !== "accepted" || !e.deposit) throw new ConvexError({ code: "deposit_not_due" });
  if (!opts.submittedInTime && e.date <= localDate(Date.now())) throw new ConvexError({ code: "event_deposit_closed" });
  const r = await ctx.db.get("restaurants", e.restaurantId);
  const owner = r?.ownerId ? await ctx.db.get("profiles", r.ownerId) : null;
  // The place must still be on Kadao to take the customer's money.
  if (!r || r.status !== "approved" || !owner || owner.suspended) throw new ConvexError({ code: "restaurant_not_taking_orders" });
  return { r, businessShare: e.deposit, kadaoFee: e.bookingFee ?? 0 };
}

/** Pays an event deposit: from the demo checkout, or when an admin confirms the customer's QR payment. */
export async function payEvent(ctx: MutationCtx, me: Doc<"profiles">, e: Doc<"restaurantEvents">, args: {
  method: GatewayMethod; simulateFailure?: boolean; manual?: ManualCharge;
}) {
    const { r, businessShare, kadaoFee } = await eventPayable(ctx, e, { submittedInTime: args.manual !== undefined });
    const result = await chargeWithSplit(ctx, {
      tenantId: e.tenantId, profileId: me._id, subject: { kind: "event", id: e._id }, business: { kind: "restaurant", id: r._id },
      method: args.method, businessShare, kadaoFee, code: `E${e._id.slice(-6).toUpperCase()}`, simulateFailure: args.simulateFailure, manual: args.manual,
    });
    if (result.status === "failed") return { status: "failed" as const };
    await ctx.db.patch("restaurantEvents", e._id, { chargeId: result.chargeId });
    const { restaurants } = await configToday(ctx, e.tenantId);
    await ctx.scheduler.runAt(Date.parse(`${e.date}T23:59:00+08:00`) + restaurants.eventSettleDays * DAY_MS, internal.restaurantEvents.settleDeposit, { eventId: e._id });
    await notifyBooking(ctx, e.tenantId, r.ownerId, "Event deposit paid", `${e.occasion} on ${dayText(e.date)} at ${clockLabel(e.time)}: the deposit is paid. It is released to you once the event is done.`);
    return { status: "paid" as const, reference: result.reference, charged: result.charged, creditApplied: result.creditApplied };
}

async function ownEvent(ctx: QueryCtx, eventId: Id<"restaurantEvents">) {
  const me = await requirePermission(ctx, "restaurant:manage_listing");
  const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
  const e = await ctx.db.get("restaurantEvents", eventId);
  if (!r || !e || e.restaurantId !== r._id) throw new ConvexError({ code: "request_not_found" });
  return { me, r, e };
}

/** The place marks an accepted event done (from its date on): a paid deposit is released to it. */
export const complete = mutation({
  args: { eventId: v.id("restaurantEvents") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { e } = await ownEvent(ctx, args.eventId);
    if (e.status !== "accepted" || e.completedAt !== undefined) throw new ConvexError({ code: "cannot_complete" });
    if (e.date > localDate(Date.now())) throw new ConvexError({ code: "too_early_to_complete" });
    if (e.chargeId) await releaseToBusiness(ctx, e.chargeId);
    await ctx.db.patch("restaurantEvents", e._id, { completedAt: Date.now() });
    return null;
  },
});

/** The place cancels an accepted event; a paid deposit and Kadao's fee go back to the customer in full. */
export const cancelByPlace = mutation({
  args: { eventId: v.id("restaurantEvents"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, r, e } = await ownEvent(ctx, args.eventId);
    if (!partnerMayCancel.event({ status: e.status, completed: e.completedAt !== undefined })) throw new ConvexError({ code: "cannot_cancel" });
    // The customer already sent the deposit: Kadao checks it first, then the place can cancel and refund it.
    if (await manualPaymentWaiting(ctx, e._id)) throw new ConvexError({ code: "customer_payment_pending" });
    const reason = cancelReason(args.reason);
    let back = "";
    if (e.chargeId) {
      const refund = await refundInFull(ctx, e.chargeId);
      back = ` ${refundSentence(refund)}`;
    }
    await ctx.db.patch("restaurantEvents", e._id, { status: "cancelled", cancelledBy: "restaurant", reply: reason });
    await partnerLetDown(ctx, { tenantId: e.tenantId, partner: { kind: "restaurant", id: r._id }, name: r.name, type: "cancelled", table: "restaurantEvents", booking: e._id, log: { actorId: me._id, detail: reason }, notices: [
      { to: e.touristId, title: "Event cancelled by the place", body: `${r.name} cancelled ${e.occasion} on ${dayText(e.date)}: ${reason}${back}` },
    ] });
    return null;
  },
});

/** Safety net: a paid deposit still held two days after the event is released to the place. */
export const settleDeposit = internalMutation({
  args: { eventId: v.id("restaurantEvents") },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db.get("restaurantEvents", eventId);
    if (!e || e.status !== "accepted" || !e.chargeId || e.completedAt !== undefined) return null;
    await releaseToBusiness(ctx, e.chargeId);
    await ctx.db.patch("restaurantEvents", e._id, { completedAt: Date.now() });
    return null;
  },
});
