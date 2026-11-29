import { canBookOnline, quoteRide, quoteStay, verificationTier } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { chargeWithSplit, releaseToBusiness } from "./lib/gateway";
import { startDispatch, terminalForTenant, uniqueTripCode } from "./lib/bookingRules";
import { fareTableFor, settingsInForce } from "./lib/tenant";
import { localDate } from "./lib/time";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NIGHTS = 30;

function nights(checkIn: string, checkOut: string) {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

/** A real YYYY-MM-DD day (Date.parse would accept 2026-02-30 and roll it over). */
function isCalendarDate(d: string) {
  if (!DATE.test(d)) return false;
  const t = Date.parse(`${d}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

/** Check-in from today (tenant-local), check-out after check-in, at most 30 nights. */
function assertStay(checkIn: string, checkOut: string) {
  const today = localDate(Date.now());
  if (!isCalendarDate(checkIn) || !isCalendarDate(checkOut)) {
    throw new ConvexError({ code: "invalid_dates" });
  }
  const n = nights(checkIn, checkOut);
  if (checkIn < today || n < 1 || n > MAX_NIGHTS) throw new ConvexError({ code: "invalid_dates" });
}

/** A tourist may have at most this many unanswered requests and inquiries open at one resort (owner inbox flood). */
const MAX_OPEN_PER_RESORT = 3;

async function assertFewOpenRequests(ctx: QueryCtx, touristId: Id<"profiles">, resortId: Id<"resorts">) {
  const [requests, inquiries] = await Promise.all([
    ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_status_and_reply",
      (q) => q.eq("touristId", touristId).eq("resortId", resortId).eq("status", "requested")).take(MAX_OPEN_PER_RESORT),
    ctx.db.query("resortBookings").withIndex("by_touristId_and_resortId_and_status_and_reply",
      (q) => q.eq("touristId", touristId).eq("resortId", resortId).eq("status", "inquiry").eq("reply", undefined)).take(MAX_OPEN_PER_RESORT),
  ]);
  if (requests.length + inquiries.length >= MAX_OPEN_PER_RESORT) throw new ConvexError({ code: "too_many_open_requests" });
}

async function notifyProfile(ctx: MutationCtx, profileId: Id<"profiles">, tenantId: Id<"tenants">, title: string, body: string) {
  await ctx.db.insert("notifications", { tenantId, profileId, type: "booking", title, body, bookingId: null, read: false });
}

/** Public resort page: tier, rooms and whether it can be booked online. */
export const get = query({
  args: { resortId: v.id("resorts"), onDate: v.string() },
  handler: async (ctx, args) => {
    const resort = await ctx.db.get("resorts", args.resortId);
    if (!resort) return null;
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const tier = verificationTier(resort.permit, args.onDate);
    return {
      _id: resort._id,
      name: resort.name,
      description: resort.description,
      location: resort.location ?? null,
      rating: resort.rating,
      ratingCount: resort.ratingCount,
      tier,
      // Listings without an owner account on Kadao have nobody to confirm a request or read an inquiry.
      canBookOnline: canBookOnline(tier) && !!resort.ownerId,
      canInquire: !!resort.ownerId,
      kind: resort.kind ?? "resort",
      rooms: rooms.map((r) => ({ _id: r._id, name: r.name, nightlyRate: r.nightlyRate, capacity: r.capacity })),
    };
  },
});

/** D-08: request a booking at a verified resort. The resort confirms or declines. */
export const request = mutation({
  args: { resortId: v.id("resorts"), roomId: v.id("rooms"), checkIn: v.string(), checkOut: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const resort = await ctx.db.get("resorts", args.resortId);
    const room = await ctx.db.get("rooms", args.roomId);
    if (!resort || resort.tenantId !== me.tenantId || !room || room.resortId !== resort._id) throw new ConvexError({ code: "unknown_resort" });
    if (!canBookOnline(verificationTier(resort.permit, localDate(Date.now())))) throw new ConvexError({ code: "inquiry_only" });
    if (!resort.ownerId) throw new ConvexError({ code: "resort_not_on_kadao" });
    assertStay(args.checkIn, args.checkOut);
    await assertFewOpenRequests(ctx, me._id, resort._id);
    // P2-04: the deposit and Kadao's fee are fixed now, paid online once the resort confirms.
    const tenant = (await ctx.db.get("tenants", resort.tenantId))!;
    const { config } = await settingsInForce(ctx, tenant, args.checkIn);
    // The place sets its own deposit; Kadao only adds its flat booking fee.
    const stayQuote = quoteStay({ nightlyRate: room.nightlyRate, nights: nights(args.checkIn, args.checkOut), depositPercent: resort.depositPercent ?? config.fees.depositPercent, bookingFee: config.fees.bookingFee });
    const id = await ctx.db.insert("resortBookings", {
      tenantId: resort.tenantId, resortId: resort._id, roomId: room._id, touristId: me._id,
      checkIn: args.checkIn, checkOut: args.checkOut, status: "requested", pickupBookingId: null, stayQuote,
    });
    await notifyProfile(ctx, resort.ownerId, resort.tenantId, "New booking request", `${room.name}, ${args.checkIn} to ${args.checkOut}. Confirm or decline in the resort console.`);
    return id;
  },
});

/** D-08: send an inquiry to any resort (the only option for pending and unverified ones). */
export const inquire = mutation({
  args: { resortId: v.id("resorts"), message: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const resort = await ctx.db.get("resorts", args.resortId);
    if (!resort || resort.tenantId !== me.tenantId) throw new ConvexError({ code: "unknown_resort" });
    if (!resort.ownerId) throw new ConvexError({ code: "resort_not_on_kadao" });
    const message = args.message.trim();
    if (message.length === 0 || message.length > 500) throw new ConvexError({ code: "invalid_message" });
    await assertFewOpenRequests(ctx, me._id, resort._id);
    const today = localDate(Date.now());
    const id = await ctx.db.insert("resortBookings", {
      tenantId: resort.tenantId, resortId: resort._id, roomId: null, touristId: me._id,
      checkIn: today, checkOut: today, status: "inquiry", pickupBookingId: null, message,
    });
    await notifyProfile(ctx, resort.ownerId, resort.tenantId, "New inquiry", message.slice(0, 120));
    return id;
  },
});

async function presentStay(ctx: QueryCtx, b: Doc<"resortBookings">) {
  const resort = await ctx.db.get("resorts", b.resortId);
  const room = b.roomId ? await ctx.db.get("rooms", b.roomId) : null;
  return {
    _id: b._id, status: b.status, checkIn: b.checkIn, checkOut: b.checkOut, message: b.message ?? null, reply: b.reply ?? null,
    resortName: resort?.name ?? "", roomName: room?.name ?? null, nightlyRate: room?.nightlyRate ?? null,
    nights: b.roomId ? nights(b.checkIn, b.checkOut) : null, pickupBookingId: b.pickupBookingId,
    resortKind: resort?.kind ?? "resort",
    stayQuote: b.stayQuote ?? null,
    depositPaid: b.chargeId !== undefined,
    depositDue: b.status === "confirmed" && b.stayQuote !== undefined && b.chargeId === undefined,
  };
}

/** One of the tourist's stays (checkout and detail). */
export const getStay = query({
  args: { resortBookingId: v.id("resortBookings") },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "stay_not_found" });
    const charge = b.chargeId ? await ctx.db.get("gatewayCharges", b.chargeId) : null;
    return { ...(await presentStay(ctx, b)), payment: charge ? { method: charge.method, reference: charge.reference, charged: charge.charged, creditApplied: charge.creditApplied } : null };
  },
});

/**
 * P2-04: after the resort confirms, the tourist secures the stay with the deposit + Kadao's fee,
 * paid through the gateway split (deposit to the resort, fee to Kadao); the rest is paid at check-in.
 */
export const payStayDeposit = mutation({
  args: { resortBookingId: v.id("resortBookings"), method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("card")), simulateFailure: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.touristId !== me._id) throw new ConvexError({ code: "stay_not_found" });
    if (b.chargeId) throw new ConvexError({ code: "already_paid" });
    if (b.status !== "confirmed" || !b.stayQuote) throw new ConvexError({ code: "deposit_not_due" });
    const resort = (await ctx.db.get("resorts", b.resortId))!;
    const result = await chargeWithSplit(ctx, {
      tenantId: b.tenantId, profileId: me._id, subject: { kind: "stay", id: b._id }, business: { kind: "resort", id: resort._id },
      method: args.method, businessShare: b.stayQuote.deposit, kadaoFee: b.stayQuote.bookingFee, code: b._id.slice(-6).toUpperCase(),
      simulateFailure: args.simulateFailure,
    });
    if (result.status === "failed") return { status: "failed" as const };
    // The resort already confirmed: its deposit is released to it (cancellation terms are the resort's, Q15).
    await releaseToBusiness(ctx, result.chargeId);
    await ctx.db.patch("resortBookings", b._id, { chargeId: result.chargeId });
    if (resort.ownerId) await notifyProfile(ctx, resort.ownerId, resort.tenantId, "Deposit paid", `The guest paid the deposit for ${b.checkIn} to ${b.checkOut}. The rest is paid at check-in.`);
    return { status: "paid" as const, reference: result.reference, charged: result.charged, creditApplied: result.creditApplied };
  },
});

/** The tourist's resort requests and inquiries. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(50);
    return await Promise.all(rows.map((b) => presentStay(ctx, b)));
  },
});

// ───────────────────────── resort owner (web console) ─────────────────────────

async function ownResort(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "resort:manage_listing");
  const resort = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", me._id)).first();
  if (!resort) throw new ConvexError({ code: "no_resort_listing" });
  return { me, resort };
}

export const setLocation = mutation({
  args: { location: v.union(v.object({ lat: v.number(), lng: v.number() }), v.null()) },
  returns: v.null(),
  handler: async (ctx, { location }) => {
    const { resort } = await ownResort(ctx);
    if (location && (!Number.isFinite(location.lat) || !Number.isFinite(location.lng)
        || Math.abs(location.lat) > 90 || Math.abs(location.lng) > 180)) {
      throw new ConvexError({ code: "invalid_resort_location" });
    }
    await ctx.db.patch("resorts", resort._id, { location: location ?? undefined });
    return null;
  },
});

/** The place's own deposit for online bookings, as a whole percent (0 = no deposit, only Kadao's fee). */
export const setDepositPercent = mutation({
  args: { depositPercent: v.number() },
  returns: v.null(),
  handler: async (ctx, { depositPercent }) => {
    const { resort } = await ownResort(ctx);
    if (!Number.isInteger(depositPercent) || depositPercent < 0 || depositPercent > 100) throw new ConvexError({ code: "invalid_deposit_percent" });
    await ctx.db.patch("resorts", resort._id, { depositPercent });
    return null;
  },
});

/** D-08: the owner's listing, rooms and guest requests. */
export const dashboard = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).take(50);
    const requests = [];
    for (const status of ["requested", "inquiry", "confirmed", "declined"] as const) {
      const rows = await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", resort._id).eq("status", status)).order("desc").take(50);
      for (const b of rows) {
        const guest = await ctx.db.get("profiles", b.touristId);
        const pickup = b.pickupBookingId ? await ctx.db.get("bookings", b.pickupBookingId) : null;
        // The resort sees the guest's first name only.
        requests.push({ ...(await presentStay(ctx, b)), guestFirstName: guest?.name.split(" ")[0] ?? "Guest", pickupStatus: pickup?.status ?? null });
      }
    }
    const tier = verificationTier(resort.permit, args.onDate);
    return {
      resort: { _id: resort._id, name: resort.name, description: resort.description, rating: resort.rating, tier, permit: resort.permit, location: resort.location ?? null, depositPercent: resort.depositPercent ?? null },
      rooms: rooms.map((r) => ({ _id: r._id, name: r.name, nightlyRate: r.nightlyRate, capacity: r.capacity })),
      requests,
    };
  },
});

/** D-08: confirm or decline a booking request. */
export const respond = mutation({
  args: { resortBookingId: v.id("resortBookings"), confirm: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.resortId !== resort._id) throw new ConvexError({ code: "request_not_found" });
    if (b.status !== "requested") throw new ConvexError({ code: "already_answered" });
    await ctx.db.patch("resortBookings", b._id, { status: args.confirm ? "confirmed" : "declined" });
    await notifyProfile(ctx, b.touristId, b.tenantId, args.confirm ? `${resort.name} confirmed your stay` : `${resort.name} cannot take your booking`, `${b.checkIn} to ${b.checkOut}.`);
    return null;
  },
});

/** D-08: the owner answers an inquiry; the tourist gets it as a notification and under Your requests. */
export const replyInquiry = mutation({
  args: { resortBookingId: v.id("resortBookings"), reply: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    const b = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!b || b.resortId !== resort._id || b.status !== "inquiry") throw new ConvexError({ code: "request_not_found" });
    if (b.reply) throw new ConvexError({ code: "already_answered" });
    const reply = args.reply.trim();
    if (reply.length === 0 || reply.length > 1000) throw new ConvexError({ code: "invalid_message" });
    await ctx.db.patch("resortBookings", b._id, { reply });
    await notifyProfile(ctx, b.touristId, b.tenantId, `${resort.name} replied`, reply.slice(0, 160));
    return null;
  },
});

/**
 * D-08: book a TODA pick-up for a confirmed guest. Creates a ride booking (fee paid by the resort)
 * from the terminal to the resort's fare zone and offers it by rotation like any ride.
 */
export const requestPickup = mutation({
  args: { resortBookingId: v.id("resortBookings") },
  handler: async (ctx, args) => {
    const { resort } = await ownResort(ctx);
    await requirePermission(ctx, "resort:request_pickup");
    const stay = await ctx.db.get("resortBookings", args.resortBookingId);
    if (!stay || stay.resortId !== resort._id) throw new ConvexError({ code: "request_not_found" });
    if (stay.status !== "confirmed") throw new ConvexError({ code: "pickup_needs_confirmed_booking" });
    if (stay.pickupBookingId) throw new ConvexError({ code: "pickup_already_requested" });
    // The pick-up is dispatched at once, so it is only for a guest arriving today.
    if (stay.checkIn !== localDate(Date.now())) throw new ConvexError({ code: "pickup_only_on_check_in_day", checkIn: stay.checkIn });
    if (!resort.fareDestinationSlug) throw new ConvexError({ code: "resort_has_no_fare_zone" });

    const tenant = await ctx.db.get("tenants", resort.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const today = localDate(Date.now());
    const table = await fareTableFor(ctx, tenant._id, today);
    const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, today);
    if (!table.entries.some((e) => e.destinationId === resort.fareDestinationSlug)) throw new ConvexError({ code: "resort_has_no_fare_zone" });
    const q = quoteRide(table, resort.fareDestinationSlug, config);
    const terminal = await terminalForTenant(ctx, tenant._id);

    const bookingId = await ctx.db.insert("bookings", {
      tenantId: tenant._id,
      touristId: stay.touristId,
      terminalId: terminal._id,
      kind: "ride",
      status: "offering",
      pickup: terminal.name,
      destinationSlug: resort.fareDestinationSlug,
      tourId: null,
      quote: { fare: q.fare, bookingFee: q.bookingFee, deposit: 0, total: q.total, driverShare: q.split.driver, platformShare: q.split.platform, fareTableVersion: q.fareTableVersion, settingsVersion },
      driverId: null,
      tripCode: await uniqueTripCode(ctx),
      requestedByResortId: resort._id,
      dropoffName: resort.name,
    });
    await ctx.db.insert("payments", {
      tenantId: tenant._id, bookingId, profileId: stay.touristId, method: "resort", amount: q.bookingFee, creditApplied: 0,
      reference: `DEMO-RESORT-${resort._id.slice(-6)}`, status: "paid",
    });
    await ctx.db.patch("resortBookings", stay._id, { pickupBookingId: bookingId });
    const booking = await ctx.db.get("bookings", bookingId);
    if (booking) await startDispatch(ctx, booking);
    return bookingId;
  },
});
