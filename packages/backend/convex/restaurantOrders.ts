import { canCloseOrder, mayServeWithoutScan, canRecordNoShow, canStartCooking, CheckoutInputError, countOf, clockLabel, customerMayCancel, dayText, DEFAULT_FULFILLMENT, inServiceArea, LOCATION_SEND, menuItemOrderable, nextOrderPhase, offersFulfillment, openAt, orderPhases, partnerMayCancel, quoteRestaurantOrder, serviceFee } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission } from "./lib/auth";
import { audit } from "./lib/audit";
import { chargeWithSplit, METHOD_LABEL, refundInFull, refundSentence, releaseToBusiness, type GatewayMethod, type ManualCharge } from "./lib/gateway";
import { configToday, operationsVersionInForce, settingsInForce, requireOpenService } from "./lib/tenant";
import { presentRider } from "./restaurants";
import { localDate } from "./lib/time";
import { idempotentMutation } from "./lib/idempotency";
import { randomCodeChars } from "./lib/bookingRules";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { addNotification, notifyBooking } from "./lib/notifications";
import { cancelReason, partnerLetDown } from "./lib/reliability";
import { requireNotMyListing } from "./lib/town";

/**
 * P2-13 restaurant pre-orders (docs/roadmap/phase-2-expand-bolinao.md). The tourist pays the whole
 * order plus Kadao's flat booking fee through the gateway's split payment: the meal is held for the
 * restaurant, Kadao keeps the fee. Cancel before cooking = full refund; a no-show after cooking
 * keeps the meal paid (the restaurant earns it).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60_000;
const MAX_UNPAID_ORDERS = 3;
// Lead time, how far ahead, answer and pay windows, cooking window, no-show grace and settling are
// tenant settings (restaurants.*, Admin > Settings).
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Manila date + time of the visit as an instant. */
function visitAt(date: string, time: string) {
  const at = Date.parse(`${date}T${time}:00+08:00`);
  if (!DATE.test(date) || !TIME.test(time) || !Number.isFinite(at) || localDate(at) !== date) throw new ConvexError({ code: "invalid_visit_time" });
  return at;
}

/** A short order code, unique among the town's orders (retries, then lengthens it). */
async function orderCode(ctx: QueryCtx, tenantId: Id<"tenants">) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = `R-${randomCodeChars(6)}`;
    const taken = await ctx.db.query("restaurantOrders").withIndex("by_tenantId_and_code", (q) => q.eq("tenantId", tenantId).eq("code", code)).first();
    if (!taken) return code;
  }
  return `R-${randomCodeChars(8)}`;
}


/** The rider's last position for an order, or null. */
export async function riderPoint(ctx: QueryCtx, orderId: Id<"restaurantOrders">) {
  const row = await ctx.db.query("liveRiderLocations").withIndex("by_orderId", (q) => q.eq("orderId", orderId)).unique();
  return row ? { lat: row.lat, lng: row.lng, at: row.at } : null;
}

/** The delivery ended or was called off: forget where the rider was. */
async function clearRiderPoint(ctx: MutationCtx, orderId: Id<"restaurantOrders">) {
  const row = await ctx.db.query("liveRiderLocations").withIndex("by_orderId", (q) => q.eq("orderId", orderId)).unique();
  if (row) await ctx.db.delete("liveRiderLocations", row._id);
}

/** The server accepts a ping this often at most; the rider page sends every LOCATION_SEND.minMs, less network slack. */
const RIDER_PING_MIN_MS = LOCATION_SEND.minMs - 5_000;

async function riderView(ctx: QueryCtx, o: Doc<"restaurantOrders">) {
  if (!o.riderId) return null;
  const rider = await ctx.db.get("restaurantRiders", o.riderId);
  if (!rider) return null;
  // The location is shared only while the order is on its way; the app decides whether it is fresh.
  const live = o.status === "out_for_delivery" ? await riderPoint(ctx, o._id) : null;
  return { ...(await presentRider(ctx, rider)), location: live };
}

async function present(ctx: QueryCtx, o: Doc<"restaurantOrders">) {
  const r = await ctx.db.get("restaurants", o.restaurantId);
  const charge = o.chargeId ? await ctx.db.get("gatewayCharges", o.chargeId) : null;
  return {
    _id: o._id, _creationTime: o._creationTime, code: o.code, status: o.status, date: o.date, time: o.time, pax: o.pax, note: o.note,
    fulfillment: o.fulfillment ?? "dine_in", deliveryAddress: o.deliveryAddress ?? null, deliveryPin: o.deliveryPin ?? null,
    phases: orderPhases(o.fulfillment ?? "dine_in"), phaseAt: o.phaseAt ?? {},
    canCancel: customerMayCancel.order(o), next: nextOrderPhase(o.status, o.fulfillment ?? "dine_in"),
    rider: await riderView(ctx, o),
    items: o.items.map((i) => ({ name: i.name, price: i.price, qty: i.qty })), quote: { ...o.quote, deliveryFee: o.quote.deliveryFee ?? 0 }, respondBy: o.respondBy ?? null,
    declineReason: o.declineReason ?? null, cancelledBy: o.cancelledBy ?? null, checkedInAt: o.checkedInAt ?? null,
    restaurant: { _id: o.restaurantId, name: r?.name ?? "Restaurant", address: r?.address ?? "", phone: r?.phone ?? null },
    payment: charge ? { method: charge.method, reference: charge.reference, charged: charge.charged, creditApplied: charge.creditApplied, status: charge.status, refunded: charge.refunded } : null,
  };
}

// ───────────────────────── tourist ─────────────────────────

/** Create an unpaid pre-order. Prices are copied from the menu now; the checkout comes next. */
export const create = idempotentMutation("restaurantOrders.create", {
  permission: "booking:create",
  args: {
    restaurantId: v.id("restaurants"),
    date: v.string(),
    time: v.string(),
    pax: v.number(),
    note: v.string(),
    items: v.array(v.object({ menuItemId: v.id("menuItems"), qty: v.number() })),
    /** Missing = dine-in. Only the methods the restaurant offers are accepted. */
    fulfillment: v.optional(v.union(v.literal("dine_in"), v.literal("pickup"), v.literal("delivery"))),
    deliveryAddress: v.optional(v.string()),
    /** Optional map pin for delivery. */
    deliveryPin: v.optional(v.object({ lat: v.number(), lng: v.number() })),
  },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "restaurants");
    const r = await ctx.db.get("restaurants", args.restaurantId);
    // Only listed restaurants take orders (pending and hidden ones are not shown to tourists).
    if (!r || r.tenantId !== me.tenantId || !r.ownerId || r.status !== "approved") throw new ConvexError({ code: "restaurant_not_found" });
    requireNotMyListing(me, r.ownerId);
    const ownerProfile = await ctx.db.get("profiles", r.ownerId);
    // A suspended owner cannot answer orders, so none are taken.
    if (!ownerProfile || ownerProfile.suspended) throw new ConvexError({ code: "restaurant_not_taking_orders" });
    const now = Date.now();
    const at = visitAt(args.date, args.time);
    const rules = (await configToday(ctx, r.tenantId)).restaurants;
    if (at < now + rules.orderLeadMinutes * MIN_MS || at > now + rules.orderMaxDaysAhead * DAY_MS) throw new ConvexError({ code: "invalid_visit_time" });
    // Only for times the restaurant is open (when it has set its weekly hours).
    if (r.hours && !openAt(r.hours, args.date, args.time)) throw new ConvexError({ code: "restaurant_closed_then", hours: r.openingHours });
    if (!Number.isInteger(args.pax) || args.pax < 1 || args.pax > 30) throw new ConvexError({ code: "invalid_pax" });
    const fulfillment = args.fulfillment ?? "dine_in";
    if (!r.acceptsPreorders || !offersFulfillment(r.fulfillment ?? DEFAULT_FULFILLMENT, fulfillment)) throw new ConvexError({ code: "fulfillment_unavailable" });
    const deliveryAddress = fulfillment === "delivery" ? (args.deliveryAddress ?? "").trim() : "";
    if (fulfillment === "delivery" && (deliveryAddress.length < 5 || deliveryAddress.length > 200)) throw new ConvexError({ code: "invalid_delivery_address" });
    const deliveryPin = fulfillment === "delivery" ? args.deliveryPin : undefined;
    if (deliveryPin && !inServiceArea(deliveryPin.lat, deliveryPin.lng)) throw new ConvexError({ code: "invalid_location" });
    const note = args.note.trim();
    if (note.length > 300) throw new ConvexError({ code: "invalid_note" });
    const recent = await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(20);
    let unpaid = 0;
    for (const old of recent.filter((o) => o.status === "pending_payment")) {
      // An unpaid order whose visit time is too close to pay is dead: close it so it stops counting.
      if (visitAt(old.date, old.time) < now + rules.payCutoffMinutes * MIN_MS && !(await manualPaymentWaiting(ctx, old._id))) await ctx.db.patch("restaurantOrders", old._id, { status: "cancelled", cancelledBy: "kadao" });
      else unpaid++;
    }
    if (unpaid >= MAX_UNPAID_ORDERS) throw new ConvexError({ code: "too_many_unpaid" });

    const items: Doc<"restaurantOrders">["items"] = [];
    for (const line of args.items) {
      const item = await ctx.db.get("menuItems", line.menuItemId);
      // TC-P2-12-02: an unavailable dish (or one from another restaurant) cannot be ordered.
      if (!item || item.restaurantId !== r._id || !menuItemOrderable(r, item)) throw new ConvexError({ code: "dish_unavailable" });
      if (items.some((i) => i.menuItemId === item._id)) throw new ConvexError({ code: "invalid_order" });
      items.push({ menuItemId: item._id, name: item.name, price: item.price, qty: line.qty });
    }
    const tenant = (await ctx.db.get("tenants", r.tenantId))!;
    const { config } = await settingsInForce(ctx, tenant, args.date);
    let quote;
    try {
      quote = quoteRestaurantOrder(items, serviceFee("restaurantOrder", config.fees, items.reduce((s, i) => s + i.price * i.qty, 0)), fulfillment === "delivery" ? r.deliveryFee ?? 0 : 0);
    } catch (e) {
      if (e instanceof CheckoutInputError) throw new ConvexError({ code: "invalid_order", field: e.field });
      throw e;
    }
    return await ctx.db.insert("restaurantOrders", {
      tenantId: r.tenantId, restaurantId: r._id, touristId: me._id, date: args.date, time: args.time, pax: args.pax, note,
      items, quote, fulfillment, ...(deliveryAddress ? { deliveryAddress } : {}), ...(deliveryPin ? { deliveryPin: { lat: deliveryPin.lat, lng: deliveryPin.lng } } : {}), status: "pending_payment", code: await orderCode(ctx, r.tenantId),
    });
  },
});

async function ownOrder(ctx: QueryCtx, orderId: Id<"restaurantOrders">) {
  const me = await requirePermission(ctx, "booking:create");
  const o = await ctx.db.get("restaurantOrders", orderId);
  if (!o || o.touristId !== me._id) throw new ConvexError({ code: "order_not_found" });
  return { me, o };
}

/** Pay the whole order + fee through the gateway split (demo). Credit pays only Kadao's fee. */
export const pay = idempotentMutation("restaurantOrders.pay", {
  permission: "booking:create",
  args: { orderId: v.id("restaurantOrders"), method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("card")), simulateFailure: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const { me, o } = await ownOrder(ctx, args.orderId);
    return await payOrder(ctx, me, o, args);
  },
});

/** Checks an order can be paid now; returns the restaurant and the split. */
export async function orderPayable(ctx: QueryCtx, o: Doc<"restaurantOrders">) {
  if (o.status !== "pending_payment") throw new ConvexError({ code: "already_paid" });
  await requireOpenService(ctx, o.tenantId, "restaurants");
  const r = await ctx.db.get("restaurants", o.restaurantId);
  const ownerProfile = r?.ownerId ? await ctx.db.get("profiles", r.ownerId) : null;
  if (!r || !r.acceptsPreorders || r.status !== "approved" || !ownerProfile || ownerProfile.suspended) throw new ConvexError({ code: "restaurant_not_taking_orders" });
  const rules = (await configToday(ctx, o.tenantId)).restaurants;
  return { r, rules, businessShare: o.quote.itemsTotal + (o.quote.deliveryFee ?? 0), kadaoFee: o.quote.bookingFee };
}

/** Pays a pre-order: from the demo checkout, or when an admin confirms the customer's QR payment. */
export async function payOrder(ctx: MutationCtx, me: Doc<"profiles">, o: Doc<"restaurantOrders">, args: {
  method: GatewayMethod; simulateFailure?: boolean; manual?: ManualCharge;
}) {
    // Checked again at payment: restaurants may have been switched off, or the restaurant hidden or its owner suspended, since the order was made.
    const { r, rules, businessShare, kadaoFee } = await orderPayable(ctx, o);
    const now = Date.now();
    const at = visitAt(o.date, o.time);
    // A QR payment sent in time may be confirmed a little later.
    if (!args.manual && at < now + rules.payCutoffMinutes * MIN_MS) throw new ConvexError({ code: "order_too_late" });
    const result = await chargeWithSplit(ctx, {
      tenantId: o.tenantId, profileId: me._id, subject: { kind: "restaurantOrder", id: o._id }, business: { kind: "restaurant", id: r._id },
      // The delivery fee is the restaurant's own; it travels with the meal in the business share.
      method: args.method, businessShare, kadaoFee, code: o.code, simulateFailure: args.simulateFailure, manual: args.manual,
    });
    if (result.status === "failed") return { status: "failed" as const };
    const respondBy = Math.min(now + rules.respondMinutes * MIN_MS, at);
    await ctx.db.patch("restaurantOrders", o._id, { status: "requested", chargeId: result.chargeId, respondBy });
    await ctx.scheduler.runAt(respondBy, internal.restaurantOrders.expireUnanswered, { orderId: o._id });
    // Safety net: an order the restaurant never closes is settled the day after the visit.
    await ctx.scheduler.runAt(at + rules.settleAfterHours * 60 * MIN_MS, internal.restaurantOrders.settleAbandoned, { orderId: o._id });
    const how = { dine_in: `${o.pax} pax, dine-in`, pickup: "pickup", delivery: "delivery" }[o.fulfillment ?? "dine_in"];
    await notifyBooking(ctx, o.tenantId, r.ownerId, "New pre-order", `${how} on ${dayText(o.date)} at ${clockLabel(o.time)}, ${countOf(o.items.reduce((n, i) => n + i.qty, 0), "dish", "dishes")}. Accept or decline in your restaurant dashboard.`);
    return { status: "paid" as const, reference: result.reference, charged: result.charged, creditApplied: result.creditApplied };
}

/** TC-P2-13-02/03: cancel with a full refund until the kitchen starts cooking. */
export const cancel = mutation({
  args: { orderId: v.id("restaurantOrders") },
  handler: async (ctx, args) => {
    const { o } = await ownOrder(ctx, args.orderId);
    if (o.status === "pending_payment") {
      if (await manualPaymentWaiting(ctx, o._id)) throw new ConvexError({ code: "manual_payment_pending" });
      await ctx.db.patch("restaurantOrders", o._id, { status: "cancelled", cancelledBy: "customer" });
      return { refunded: null };
    }
    if (!customerMayCancel.order(o)) throw new ConvexError({ code: "cannot_cancel", status: o.status });
    const refund = await refundInFull(ctx, o.chargeId!);
    await ctx.db.patch("restaurantOrders", o._id, { status: "cancelled", cancelledBy: "customer" });
    const r = await ctx.db.get("restaurants", o.restaurantId);
    await notifyBooking(ctx, o.tenantId, r?.ownerId ?? null, "Pre-order cancelled", `Order ${o.code} (${dayText(o.date)} ${clockLabel(o.time)}) was cancelled by the customer before cooking.`);
    return { refunded: refund };
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(50);
    return await Promise.all(rows.filter((o) => o.status !== "cancelled" || o.chargeId).map((o) => present(ctx, o)));
  },
});

export const get = query({
  args: { orderId: v.id("restaurantOrders") },
  handler: async (ctx, args) => {
    const { o } = await ownOrder(ctx, args.orderId);
    return await present(ctx, o);
  },
});

/** The order expires (full refund) if the restaurant does not answer in time. */
export const expireUnanswered = internalMutation({
  args: { orderId: v.id("restaurantOrders") },
  handler: async (ctx, args) => {
    const o = await ctx.db.get("restaurantOrders", args.orderId);
    if (!o || o.status !== "requested") return null;
    await refundInFull(ctx, o.chargeId!);
    await ctx.db.patch("restaurantOrders", o._id, { status: "expired" });
    const late = await ctx.db.get("restaurants", o.restaurantId);
    const customer = { to: o.touristId, title: "Pre-order not answered", body: `The restaurant did not answer order ${o.code} in time. Your payment is refunded in full.` };
    if (!late) await notifyBooking(ctx, o.tenantId, customer.to, customer.title, customer.body);
    else await partnerLetDown(ctx, { tenantId: o.tenantId, partner: { kind: "restaurant", id: late._id }, name: late.name, type: "no_answer", table: "restaurantOrders", booking: o._id, log: { actorId: null }, notices: [customer] });
    return null;
  },
});

/** Refund an open order whose fulfillment deadline passed. */
export const settleAbandoned = internalMutation({
  args: { orderId: v.id("restaurantOrders") },
  handler: async (ctx, args) => {
    const o = await ctx.db.get("restaurantOrders", args.orderId);
    if (!o || !o.chargeId) return null;
    if (o.status === "confirmed" || o.status === "preparing" || o.status === "cooking" || o.status === "ready" || o.status === "out_for_delivery") {
      await refundInFull(ctx, o.chargeId);
      await ctx.db.patch("restaurantOrders", o._id, { status: "cancelled", cancelledBy: "kadao", declineReason: "Fulfillment was not confirmed before the deadline. You were refunded in full.", riderToken: undefined, riderLocation: undefined });
      await clearRiderPoint(ctx, o._id);
      const customer = { to: o.touristId, title: "Pre-order refunded", body: `Fulfillment of ${o.code} was not confirmed, so your payment was refunded in full.` };
      const restaurant = await ctx.db.get("restaurants", o.restaurantId);
      if (!restaurant) await notifyBooking(ctx, o.tenantId, customer.to, customer.title, customer.body);
      else await partnerLetDown(ctx, { tenantId: o.tenantId, partner: { kind: "restaurant", id: restaurant._id }, name: restaurant.name, type: "not_fulfilled", table: "restaurantOrders", booking: o._id, log: { actorId: null }, notices: [
        customer, { to: restaurant.ownerId, title: "Pre-order expired", body: `${o.code} was refunded because fulfillment was not confirmed before the deadline.` },
      ] });
    }
    return null;
  },
});

// ───────────────────────── restaurant ─────────────────────────

async function ownerOrder(ctx: QueryCtx, orderId: Id<"restaurantOrders">) {
  const me = await requirePermission(ctx, "restaurant:manage_listing");
  const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
  const o = await ctx.db.get("restaurantOrders", orderId);
  if (!r || !o || o.restaurantId !== r._id) throw new ConvexError({ code: "order_not_found" });
  return { me, r, o };
}

/** The restaurant's pre-orders by status. Customers appear by first name only. */
/** The kitchen's timing rules in force (tenant settings), so the console shows the same limits the server applies. */
export const kitchenRules = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const today = localDate(Date.now());
    const version = await operationsVersionInForce(ctx, tenant._id, today);
    if (!version) return null;
    const { config: { restaurants } } = await settingsInForce(ctx, tenant, today, version);
    return { cookWindowMinutes: restaurants.cookWindowMinutes, noShowGraceMinutes: restaurants.noShowGraceMinutes };
  },
});

/** The kitchen groups of the restaurant console (P2-13). */
const ORDER_GROUPS = {
  new: ["requested"],
  active: ["confirmed", "preparing", "cooking", "ready", "out_for_delivery"],
  done: ["served", "no_show", "declined", "expired", "cancelled"],
} as const satisfies Record<string, readonly Doc<"restaurantOrders">["status"][]>;

/** One page of the restaurant's orders in a group, newest first. Customers appear by first name only. */
export const inboxPage = query({
  args: { group: v.union(v.literal("new"), v.literal("active"), v.literal("done")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { group, paginationOpts }) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return { page: [], isDone: true, continueCursor: "" };
    const statuses = ORDER_GROUPS[group];
    const result = await ctx.db.query("restaurantOrders").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id))
      .filter((q) => q.or(...statuses.map((s) => q.eq(q.field("status"), s))))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25), maximumRowsRead: 500 });
    const page = [];
    for (const o of result.page) {
      const guest = await ctx.db.get("profiles", o.touristId);
      page.push({ ...(await present(ctx, o)), guestFirstName: guest?.name.split(" ")[0] ?? "Guest", riderToken: o.status === "out_for_delivery" ? o.riderToken ?? null : null });
    }
    return { ...result, page };
  },
});

/** How many orders are in each group (shown on the group buttons; capped at 99+). */
export const inboxCounts = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    const counts = { new: 0, active: 0, done: 0 };
    if (!r) return counts;
    for (const [group, statuses] of Object.entries(ORDER_GROUPS) as [keyof typeof counts, readonly Doc<"restaurantOrders">["status"][]][]) {
      for (const s of statuses) counts[group] += (await ctx.db.query("restaurantOrders").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", s)).take(100)).length;
    }
    return counts;
  },
});

export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "restaurant:manage_listing");
    const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
    if (!r) return [];
    const rows = [];
    for (const status of ["requested", "confirmed", "preparing", "cooking", "ready", "out_for_delivery", "served", "no_show", "declined", "expired", "cancelled"] as const) {
      const docs = await ctx.db.query("restaurantOrders").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", status)).order("desc").take(50);
      for (const o of docs) {
        const guest = await ctx.db.get("profiles", o.touristId);
        // The owner sends this link to the rider (no Kadao account needed); it only shares GPS for this order.
      rows.push({ ...(await present(ctx, o)), guestFirstName: guest?.name.split(" ")[0] ?? "Guest", riderToken: o.status === "out_for_delivery" ? o.riderToken ?? null : null });
      }
    }
    return rows;
  },
});

export const respond = mutation({
  args: { orderId: v.id("restaurantOrders"), accept: v.boolean(), reason: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { o, r } = await ownerOrder(ctx, args.orderId);
    if (o.status !== "requested") throw new ConvexError({ code: "already_answered" });
    if (args.accept) {
      await ctx.db.patch("restaurantOrders", o._id, { status: "confirmed", phaseAt: { confirmed: Date.now() } });
      await notifyBooking(ctx, o.tenantId, o.touristId, "Pre-order confirmed", `${r.name} confirmed your order ${o.code} for ${dayText(o.date)} at ${clockLabel(o.time)}.`);
      return null;
    }
    const reason = (args.reason ?? "").trim();
    if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
    const refund = await refundInFull(ctx, o.chargeId!);
    await ctx.db.patch("restaurantOrders", o._id, { status: "declined", declineReason: reason });
    await notifyBooking(ctx, o.tenantId, o.touristId, "Pre-order declined", `${r.name} declined order ${o.code}: ${reason} ${refundSentence(refund)}`);
    return null;
  },
});

const PHASE_NOTICE: Partial<Record<string, (o: Doc<"restaurantOrders">, name: string) => [string, string]>> = {
  preparing: (o, name) => ["Order being prepared", `${name} is preparing order ${o.code}. You can still cancel for a full refund until cooking starts.`],
  cooking: (o, name) => ["Order cooking", `${name} started cooking order ${o.code}. It can no longer be cancelled.`],
  ready: (o, name) => o.fulfillment === "pickup"
    ? ["Order ready for pickup", `Order ${o.code} is ready at ${name}. Come any time to pick it up.`]
    : o.fulfillment === "delivery"
      ? ["Order ready", `Order ${o.code} is ready and will go out for delivery soon.`]
      : ["Your table is ready", `Order ${o.code} is ready at ${name}. Come any time; show code ${o.code}.`],
  out_for_delivery: (o, name) => ["Order on the way", `${name}'s rider is bringing order ${o.code} to ${o.deliveryAddress ?? "your address"}.`],
};

/** The kitchen moves the order to its next phase (preparing → cooking → ready → out for delivery). The customer is told each time. */
export const advance = mutation({
  args: { orderId: v.id("restaurantOrders"), riderId: v.optional(v.id("restaurantRiders")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { o, r } = await ownerOrder(ctx, args.orderId);
    const next = nextOrderPhase(o.status, o.fulfillment ?? "dine_in");
    if (!next) throw new ConvexError({ code: "invalid_order_step" });
    // Cooking ends the customer's right to cancel, so it can start only shortly before the visit.
    const visit = visitAt(o.date, o.time);
    const cookWindowMs = (await configToday(ctx, o.tenantId)).restaurants.cookWindowMinutes * MIN_MS;
    if (next === "cooking" && !canStartCooking(visit, Date.now(), cookWindowMs)) throw new ConvexError({ code: "too_early_to_cook", from: visit - cookWindowMs });
    let rider: Partial<Doc<"restaurantOrders">> = {};
    if (next === "out_for_delivery") {
      // Delivery always goes with one of the restaurant's own active riders.
      const chosen = args.riderId ? await ctx.db.get("restaurantRiders", args.riderId) : null;
      if (!chosen || chosen.restaurantId !== r._id || !chosen.active) throw new ConvexError({ code: "rider_not_found" });
      rider = { riderId: chosen._id, riderToken: riderToken(), riderLocation: undefined };
    }
    await ctx.db.patch("restaurantOrders", o._id, { status: next, phaseAt: { ...o.phaseAt, [next]: Date.now() }, ...rider });
    const notice = PHASE_NOTICE[next]?.(o, r.name);
    if (notice) await notifyBooking(ctx, o.tenantId, o.touristId, notice[0], notice[1], next === "ready" ? undefined : false);
    return null;
  },
});

/** The restaurant cannot make a confirmed order after all (ran out, closed by a storm): the customer gets everything back. */
export const cancelByRestaurant = mutation({
  args: { orderId: v.id("restaurantOrders"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { me, o, r } = await ownerOrder(ctx, args.orderId);
    if (!partnerMayCancel.order({ status: o.status, paid: Boolean(o.chargeId) }) || !o.chargeId) throw new ConvexError({ code: "cannot_cancel", status: o.status });
    const reason = cancelReason(args.reason);
    const refund = await refundInFull(ctx, o.chargeId);
    await ctx.db.patch("restaurantOrders", o._id, { status: "cancelled", cancelledBy: "restaurant", declineReason: reason, riderToken: undefined, riderLocation: undefined });
    await clearRiderPoint(ctx, o._id);
    await partnerLetDown(ctx, { tenantId: o.tenantId, partner: { kind: "restaurant", id: r._id }, name: r.name, type: "cancelled", table: "restaurantOrders", booking: o._id, log: { actorId: me._id, detail: reason }, notices: [
      { to: o.touristId, title: "The restaurant cancelled your order", body: `${r.name} cancelled order ${o.code}: ${reason} ${refundSentence(refund)}` },
    ] });
    return null;
  },
});

/** Served (picked up / delivered) once ready, or no-show once cooking (TC-P2-13-04): either way the meal is released to the restaurant. */
export const complete = mutation({
  args: { orderId: v.id("restaurantOrders"), outcome: v.union(v.literal("served"), v.literal("no_show")) },
  handler: async (ctx, args) => {
    const { o, r } = await ownerOrder(ctx, args.orderId);
    await closeOrder(ctx, o, r, args.outcome, { byScan: false });
    return null;
  },
});

/**
 * Served (picked up / delivered) or no-show: either way the meal is released to the restaurant. Dine-in and pickup
 * orders from the check-in QR's start (checkIns.ts) are served only by the restaurant scanning the customer's QR at
 * the hand-over; the rider hands over deliveries, and a no-show has no customer to scan. A customer who was scanned in
 * but not again at the hand-over must not lock the restaurant's money: from the next day the button works.
 */
export async function closeOrder(ctx: MutationCtx, o: Doc<"restaurantOrders">, r: Doc<"restaurants">, outcome: "served" | "no_show", { byScan }: { byScan: boolean }) {
  if (!canCloseOrder(o.status, outcome, o.fulfillment ?? "dine_in")) throw new ConvexError({ code: "invalid_order_step" });
  // A no-show keeps the customer's money, so it can be recorded only after the visit time has passed.
  const graceMs = (await configToday(ctx, o.tenantId)).restaurants.noShowGraceMinutes * MIN_MS;
  // The scan proved the customer came: not a no-show.
  if (outcome === "no_show" && o.checkedInAt !== undefined) throw new ConvexError({ code: "customer_checked_in" });
  if (outcome === "no_show" && !canRecordNoShow(visitAt(o.date, o.time), Date.now(), graceMs)) throw new ConvexError({ code: "too_early_for_no_show" });
  if (outcome === "served" && !byScan && !mayServeWithoutScan({ fulfillment: o.fulfillment ?? "dine_in", date: o.date, checkedIn: o.checkedInAt !== undefined }, localDate(Date.now()))) {
    throw new ConvexError({ code: "complete_by_scan" });
  }
  await releaseToBusiness(ctx, o.chargeId!);
  await ctx.db.patch("restaurantOrders", o._id, {
    status: outcome, ...(outcome === "served" ? { phaseAt: { ...o.phaseAt, served: Date.now() } } : {}),
    // The delivery is over: the rider's link stops working and the last position is dropped.
    riderToken: undefined, riderLocation: undefined,
  });
  await clearRiderPoint(ctx, o._id);
  const done = { dine_in: "Enjoy your meal", pickup: "Picked up", delivery: "Delivered" }[o.fulfillment ?? "dine_in"];
  await notifyBooking(ctx, o.tenantId, o.touristId, outcome === "served" ? `${done}: ${o.code}` : `Order ${o.code} marked no-show`, outcome === "served" ? `Thank you for ordering from ${r.name} on Kadao.` : `${r.name} marked order ${o.code} as not collected. The meal stays paid; ask the restaurant if this is a mistake.`);
}

function riderToken() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const TOKEN = /^[0-9a-f]{36}$/;

async function orderByRiderToken(ctx: QueryCtx, token: string) {
  if (!TOKEN.test(token)) return null;
  const o = await ctx.db.query("restaurantOrders").withIndex("by_riderToken", (q) => q.eq("riderToken", token)).unique();
  return o && o.status === "out_for_delivery" ? o : null;
}

/** The rider's page (opened from the link the restaurant sends): where to deliver. No Kadao account needed. */
export const riderJob = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const o = await orderByRiderToken(ctx, token);
    if (!o) return null;
    const r = await ctx.db.get("restaurants", o.restaurantId);
    const guest = await ctx.db.get("profiles", o.touristId);
    const rider = o.riderId ? await ctx.db.get("restaurantRiders", o.riderId) : null;
    return {
      code: o.code, restaurant: r?.name ?? "Restaurant", address: o.deliveryAddress ?? "", pin: o.deliveryPin ?? null, customer: guest?.name.split(" ")[0] ?? "Guest",
      items: o.items.map((i) => ({ name: i.name, qty: i.qty })), note: o.note, rider: rider ? rider.name : null,
      lastPing: (await riderPoint(ctx, o._id))?.at ?? null,
    };
  },
});

/** The rider's phone shares its GPS position while delivering (see LOCATION_SEND for how often). */
export const riderPing = mutation({
  args: { token: v.string(), lat: v.number(), lng: v.number() },
  returns: v.object({ ok: v.boolean() }),
  handler: async (ctx, { token, lat, lng }) => {
    const o = await orderByRiderToken(ctx, token);
    if (!o) return { ok: false };
    // Pangasinan and the provinces around it: anything else is a bad reading or a spoofed call.
    if (!inServiceArea(lat, lng)) throw new ConvexError({ code: "invalid_location" });
    const now = Date.now();
    const current = await ctx.db.query("liveRiderLocations").withIndex("by_orderId", (q) => q.eq("orderId", o._id)).unique();
    if (current && now - current.at < RIDER_PING_MIN_MS) return { ok: true };
    if (current) await ctx.db.patch("liveRiderLocations", current._id, { lat, lng, at: now });
    else await ctx.db.insert("liveRiderLocations", { orderId: o._id, lat, lng, at: now });
    return { ok: true };
  },
});

