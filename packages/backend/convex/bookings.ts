import { MAX_CHARTER_RETURN_HOURS, TRIP_LABEL, charterCancellation, driverLateAt, formatPesoExact, inServiceArea, quoteRide, shouldStoreRidePoint, type VehicleType } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { optionalProfile, requirePermission, requireProfile } from "./lib/auth";
import { audit } from "./lib/audit";
import { driverPhotoUrl } from "./lib/driverPhoto";
import { addRefunds, cancelReturnLeg, NO_REFUND, notify, refundRide, refundSentence, withdrawOffers, type RideRefund } from "./lib/booking";
import { assertUnpaidLimit, cleanPickup, confirmedTooLate, pickupDayFor, startDispatch, dispatchAreaFor, uniqueTripCode, unpaidExpiresAt, newTripSecret } from "./lib/bookingRules";
import { dispatchWaiting, DRIVER_VEHICLE, giveTripBack, isBookedCharter, leaveLines, manilaWhen, notifyDriver, offerFrom, offerNext } from "./lib/dispatch";
import { recordDriverStrike } from "./lib/reliability";
import { appendCredit, spendableCredit } from "./lib/ledger";
import { assertManualAmount, demoPaymentsEnabled, type ManualCharge } from "./lib/gateway";
import { manualReference } from "./lib/refundTransfer";
import { pickupCancelled } from "./lib/resortPickup";
import { oneWayQuote, returnQuote, ridePlaces } from "./lib/rideRoutes";
import { configToday, fareTableFor, settingsInForce, tourCutoffFor, requireOpenService } from "./lib/tenant";
import { idempotentMutation } from "./lib/idempotency";
import { charterBookingFields, priceCharter } from "./rideRates";
import { tripType, vehicleType } from "./schema";
import { manualPaymentWaiting } from "./lib/manualPayment";
import { DAY_MS, localDate } from "./lib/time";
import { notifyActiveRoles } from "./lib/notify";
import { driverToReport, REPORT_CATEGORIES, tripReports } from "./safety";
import { requireInTown } from "./lib/town";
import { routeView } from "./lib/routes";
import { bookingSpotPhoto } from "./lib/spotPhotos";

async function ownBooking(ctx: QueryCtx, bookingId: Id<"bookings">): Promise<{ me: Doc<"profiles">; booking: Doc<"bookings"> }> {
  const me = await requireProfile(ctx);
  const booking = await ctx.db.get("bookings", bookingId);
  // Same error for "missing" and "not yours" so ids can't be probed.
  if (!booking || booking.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
  return { me, booking };
}


/**
 * D-03 (before 2026-12-07): a ride at the old TODA fare, paid as a booking fee online plus the fare in
 * cash to the driver. Rides are now private charters (createCharter); no app can call this any more.
 * It stays internal so tests can make a plain cash-fare ride, the shape older bookings in the database
 * still have, and check the dispatch, refund and settlement rules that apply to them.
 */
export const createRide = internalMutation({
  args: {
    destinationSlug: v.string(),
    pickup: v.string(),
    pickupPlace: v.optional(v.string()),
    expectedQuote: v.optional(v.object({ fareTableVersion: v.number(), settingsVersion: v.number() })),
    pickupAt: v.union(v.number(), v.null()),
    /** Two-way ride: when to be picked up for the way back (a second, linked ride with its own fee). */
    returnAt: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "rides");
    const now = Date.now();
    const pickupAt = args.pickupAt ?? now;
    const pickupDay = pickupDayFor(pickupAt, now);

    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const { queue } = (await settingsInForce(ctx, tenant, localDate(now))).config;
    await assertUnpaidLimit(ctx, me._id, queue);
    const table = await fareTableFor(ctx, tenant._id, pickupDay);
    const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, pickupDay);
    const places = args.pickupPlace === undefined ? null : await ridePlaces(ctx, tenant._id);
    const origin = places?.find((place) => place.id === args.pickupPlace);
    const destination = places?.find((place) => place.id === args.destinationSlug);
    if (places && (!origin || !destination)) throw new ConvexError({ code: "ride_route_unavailable" });
    const q = origin && destination
      ? oneWayQuote(table, config, origin.id, destination.id)
      : table.entries.some((entry) => entry.destinationId === args.destinationSlug)
        ? quoteRide(table, args.destinationSlug, config)
        : null;
    if (!q) throw new ConvexError({ code: origin ? "ride_route_unavailable" : "unknown_destination" });
    if (args.expectedQuote && (args.expectedQuote.fareTableVersion !== q.fareTableVersion || args.expectedQuote.settingsVersion !== settingsVersion)) {
      throw new ConvexError({ code: "ride_quote_changed" });
    }

    const terminal = await dispatchAreaFor(ctx, tenant._id);

    const outboundId = await ctx.db.insert("bookings", {
      tenantId: tenant._id,
      touristId: me._id,
      terminalId: terminal._id,
      kind: "ride",
      status: "pending_payment",
      pickup: origin?.name ?? cleanPickup(args.pickup),
      ...(origin && destination ? {
        pickupPlace: origin.id, dropoffName: destination.name,
        ...(origin.location ? { pickupLocation: origin.location } : {}),
        ...(destination.location ? { dropoffLocation: destination.location } : {}),
      } : {}),
      ...(args.pickupAt !== null ? { pickupAt } : {}),
      destinationSlug: args.destinationSlug,
      tourId: null,
      quote: {
        fare: q.fare,
        bookingFee: q.bookingFee,
        deposit: q.deposit,
        total: q.total,
        driverShare: q.split.driver,
        platformShare: q.split.platform,
        fareTableVersion: q.fareTableVersion,
        settingsVersion,
      },
      driverId: null,
      tripCode: await uniqueTripCode(ctx, tenant._id),
      qrSecret: newTripSecret(),
    });

    if (args.returnAt === undefined || args.returnAt === null) return outboundId;

    // Two-way: the way back is its own ride (official fare + booking fee), dispatched at its time.
    const returnAt = args.returnAt;
    if (returnAt < pickupAt + queue.returnGapMinutes * 60_000) throw new ConvexError({ code: "invalid_return_time" });
    const returnDay = pickupDayFor(returnAt, now);
    await assertUnpaidLimit(ctx, me._id, queue);
    const returnTable = await fareTableFor(ctx, tenant._id, returnDay);
    const returnSettings = await settingsInForce(ctx, tenant, returnDay);
    const back = origin && destination
      ? returnQuote(returnTable, returnSettings.config, origin.id, destination.id)
      : quoteRide(returnTable, args.destinationSlug, returnSettings.config);
    if (!back) throw new ConvexError({ code: "ride_route_unavailable" });
    const destinationName = destination?.name
      ?? (await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id).eq("slug", args.destinationSlug)).unique())?.name
      ?? args.destinationSlug;
    await ctx.db.insert("bookings", {
      tenantId: tenant._id,
      touristId: me._id,
      terminalId: terminal._id,
      kind: "ride",
      status: "pending_payment",
      pickup: destinationName,
      ...(origin && destination ? { pickupPlace: destination.id } : {}),
      dropoffName: origin?.name ?? cleanPickup(args.pickup),
      pickupAt: returnAt,
      // The fare zone is the same in both directions; place-to-place rides use the reverse route.
      destinationSlug: origin && destination ? origin.id : args.destinationSlug,
      tourId: null,
      quote: {
        fare: back.fare,
        bookingFee: back.bookingFee,
        deposit: back.deposit,
        total: back.total,
        driverShare: back.split.driver,
        platformShare: back.split.platform,
        fareTableVersion: back.fareTableVersion,
        settingsVersion: returnSettings.version,
      },
      driverId: null,
      tripCode: await uniqueTripCode(ctx, tenant._id),
      qrSecret: newTripSecret(),
      returnOf: outboundId,
    });
    return outboundId;
  },
});

/**
 * Private charter ride (decided 2026-12-07): Kadao's own price per km (or a half or whole day), paid
 * in full online before the ride. Booked ahead only (rate card minLeadMinutes) while payments are
 * confirmed by hand. A two-way ride is one booking: the same driver waits and brings the tourist back.
 */
export const createCharter = idempotentMutation("bookings.createCharter", {
  permission: "booking:create",
  args: {
    vehicle: vehicleType,
    tripType,
    from: v.string(),
    to: v.optional(v.string()),
    pickupAt: v.number(),
    returnAt: v.optional(v.number()),
    expected: v.object({ rateVersion: v.number(), settingsVersion: v.number(), total: v.number() }),
    /** A driver the tourist rode with before (pastDrivers), asked first. */
    requestDriverId: v.optional(v.id("drivers")),
    /** A suggested route (a former tour package) for a half-day or whole-day ride: the driver sees its stops. */
    routeId: v.optional(v.id("tours")),
  },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "rides");
    const now = Date.now();
    const priced = await priceCharter(ctx, me.tenantId, { vehicle: args.vehicle, tripType: args.tripType, from: args.from, to: args.to, ...(args.vehicle === "boat" && args.routeId !== undefined ? { route: args.routeId } : {}) });
    const { quote, card, origin, destination } = priced;
    if (args.expected.rateVersion !== priced.rateVersion || args.expected.settingsVersion !== priced.settingsVersion || args.expected.total !== quote.total) {
      throw new ConvexError({ code: "ride_quote_changed" });
    }
    if (!Number.isSafeInteger(args.pickupAt) || args.pickupAt < now + card.minLeadMinutes * 60_000) {
      throw new ConvexError({ code: "ride_too_soon", minutes: card.minLeadMinutes });
    }
    if (args.pickupAt > now + card.bookAheadDays * DAY_MS) throw new ConvexError({ code: "advance_booking_unavailable" });
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const { queue } = (await settingsInForce(ctx, tenant, localDate(now))).config;
    let returnAt: number | undefined;
    if (args.tripType === "two_way") {
      returnAt = args.returnAt;
      if (returnAt === undefined || !Number.isSafeInteger(returnAt) || returnAt < args.pickupAt + queue.returnGapMinutes * 60_000 || returnAt > args.pickupAt + MAX_CHARTER_RETURN_HOURS * 3_600_000) {
        throw new ConvexError({ code: "invalid_return_time" });
      }
    }
    await assertUnpaidLimit(ctx, me._id, queue);
    if (args.requestDriverId !== undefined && !(await pastDriversOf(ctx, me, args.vehicle)).some((d) => d.driverId === args.requestDriverId)) {
      throw new ConvexError({ code: "driver_not_requestable" });
    }
    // The driver must be able to reach the tourist (decided 2026-12-08).
    if (!me.phone) throw new ConvexError({ code: "phone_required" });
    const terminal = await dispatchAreaFor(ctx, tenant._id);
    const timed = args.tripType === "half_day" || args.tripType === "whole_day";
    const route = args.routeId !== undefined ? await ctx.db.get("tours", args.routeId) : null;
    if (args.routeId !== undefined) {
      requireInTown(route, me, "unknown_tour");
      if (!timed) throw new ConvexError({ code: "route_needs_day_ride" });
    }
    // The ride they saved while none could be booked is now this booking.
    for (const r of await ctx.db.query("rideRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(100)) {
      if (r.vehicle === args.vehicle && r.tripType === args.tripType && r.from === args.from && (timed || r.to === args.to)) await ctx.db.delete("rideRequests", r._id);
    }
    return await ctx.db.insert("bookings", {
      tenantId: tenant._id,
      touristId: me._id,
      terminalId: terminal._id,
      kind: "ride",
      status: "pending_payment",
      pickup: origin.name,
      pickupPlace: origin.id,
      ...(origin.location ? { pickupLocation: origin.location } : {}),
      dropoffName: destination?.name ?? (route ? `${args.vehicle === "boat" ? "Boat trip" : TRIP_LABEL[args.tripType]}: ${route.name}` : timed ? `${TRIP_LABEL[args.tripType]} from ${origin.name}` : origin.name),
      ...(destination?.location ? { dropoffLocation: destination.location } : {}),
      pickupAt: args.pickupAt,
      destinationSlug: destination?.id ?? null,
      tourId: route?._id ?? null,
      ...charterBookingFields(priced, { vehicle: args.vehicle, tripType: args.tripType, returnAt }),
      driverId: null,
      ...(args.requestDriverId !== undefined ? { requestedDriverId: args.requestDriverId } : {}),
      tripCode: await uniqueTripCode(ctx, tenant._id),
      qrSecret: newTripSecret(),
    });
  },
});

/**
 * Drivers the tourist rode with before (completed rides) who can drive this vehicle now: the ones they
 * may ask for when booking (decided 2026-12-08). Never a driver they seriously reported.
 */
async function pastDriversOf(ctx: QueryCtx, me: Doc<"profiles">, vehicle: VehicleType) {
  const rides = await ctx.db.query("bookings").withIndex("by_touristId_and_status", (q) => q.eq("touristId", me._id).eq("status", "completed")).order("desc").take(100);
  const lastRide = new Map<Id<"drivers">, number>();
  for (const b of rides) if (b.driverId && !lastRide.has(b.driverId)) lastRide.set(b.driverId, b.pickupAt ?? b._creationTime);
  const drivers = [];
  for (const [driverId, lastRideAt] of lastRide) {
    const d = await ctx.db.get("drivers", driverId);
    if (!d || d.tenantId !== me.tenantId || d.status !== "approved" || d.vehicle !== DRIVER_VEHICLE[vehicle]) continue;
    const p = await ctx.db.get("profiles", d.profileId);
    if (!p || p.suspended || p.activeRole !== "driver") continue;
    const reported = await ctx.db.query("reports").withIndex("by_reporterId_and_driverId_and_serious", (q) =>
      q.eq("reporterId", me._id).eq("driverId", driverId).eq("serious", true)).first();
    if (reported) continue;
    drivers.push({ driverId, name: p.name.split(/\s+/)[0] || p.name, lastRideAt });
  }
  return drivers;
}

export const pastDrivers = query({
  args: { vehicle: vehicleType },
  handler: async (ctx, { vehicle }) => {
    const me = await requirePermission(ctx, "booking:create");
    return await pastDriversOf(ctx, me, vehicle);
  },
});

/** What the tourist pays online for a booking: the full price for a charter, else the fee (and deposit). */
export const paidOnline = (q: Doc<"bookings">["quote"]) => q.prepaid ? q.total : q.bookingFee + q.deposit;

/** The unpaid return leg of a two-way ride, if any. */
async function returnLegOf(ctx: QueryCtx, bookingId: Id<"bookings">) {
  return await ctx.db.query("bookings").withIndex("by_returnOf", (q) => q.eq("returnOf", bookingId)).first();
}

/**
 * Demo checkout: pays the booking fee (never the fare — that is cash to the driver).
 * Credit is applied first. `simulateFailure` lets the demo show a failed payment.
 * Without a gateway, the tourist pays by QR instead and an admin confirms (manualPayments.ts).
 */
export const payBookingFee = idempotentMutation("bookings.payBookingFee", {
  args: {
    bookingId: v.id("bookings"),
    method: v.union(v.literal("gcash"), v.literal("maya")),
    simulateFailure: v.optional(v.boolean()),
    /** Pay with credit only (the app's automatic checkout): never charge the method instead. */
    creditOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { me, booking } = await ownBooking(ctx, args.bookingId);
    return await payRideFee(ctx, me, booking, args);
  },
});

/** What the tourist pays now for a ride or tour (both legs of a two-way ride), after their credit. */
export async function rideAmountDue(ctx: QueryCtx, me: Doc<"profiles">, booking: Doc<"bookings">) {
  const returnLeg = await returnLegOf(ctx, booking._id);
  const legs = returnLeg?.status === "pending_payment" ? [booking, returnLeg] : [booking];
  const totalFee = legs.reduce((sum, b) => sum + paidOnline(b.quote), 0);
  const credit = await spendableCredit(ctx, me._id);
  return { legs, totalFee, credit, due: totalFee - Math.min(credit, totalFee) };
}

/** Pays a ride's fee(s): from the demo checkout, or when an admin confirms the tourist's QR payment. */
export async function payRideFee(ctx: MutationCtx, me: Doc<"profiles">, booking: Doc<"bookings">, args: {
  method: "gcash" | "maya"; simulateFailure?: boolean; creditOnly?: boolean; manual?: ManualCharge;
}) {
    if (booking.status !== "pending_payment") throw new ConvexError({ code: "already_paid" });
    // Paying hours later would send a driver to a pickup time that is long past (and an old quote).
    // A QR payment was sent in time (checked when it was submitted); the admin may confirm it later.
    const { queue } = await configToday(ctx, booking.tenantId);
    if (!args.manual && Date.now() >= unpaidExpiresAt(booking, queue.payWithinMinutes)) throw new ConvexError({ code: "booking_expired" });
    const tooLate = args.manual !== undefined && confirmedTooLate(booking, queue.payWithinMinutes, Date.now());

    const amounts = await rideAmountDue(ctx, me, booking);
    const { legs, totalFee, due } = amounts;
    let credit = amounts.credit;
    // The credit was spent elsewhere since the app checked: nothing is written, the tourist chooses again.
    if (args.creditOnly && credit < totalFee) throw new ConvexError({ code: "credit_insufficient" });
    if (args.manual) assertManualAmount(args.manual, due);
    else if (credit < totalFee && !demoPaymentsEnabled()) {
      throw new ConvexError({ code: "payment_provider_unavailable" });
    }
    const referenceFor = (code: string) => args.manual ? manualReference(args.method, args.manual) : `DEMO-${args.method.toUpperCase()}-${code}`;
    const reference = referenceFor(booking.tripCode);

    if (args.simulateFailure && !args.manual && totalFee > credit) {
      await ctx.db.insert("payments", { tenantId: booking.tenantId, bookingId: booking._id, profileId: me._id, method: args.method, amount: totalFee - Math.min(credit, totalFee), creditApplied: 0, reference, status: "failed" });
      return { status: "failed" as const };
    }

    let charged = 0;
    let creditUsed = 0;
    for (const leg of legs) {
      const fee = paidOnline(leg.quote);
      const creditApplied = Math.min(credit, fee);
      const toCharge = fee - creditApplied;
      if (creditApplied > 0) {
        await appendCredit(ctx, { tenantId: leg.tenantId, profileId: me._id, kind: "debit_checkout", amount: creditApplied, ref: leg._id });
        credit -= creditApplied;
      }
      await ctx.db.insert("payments", {
        tenantId: leg.tenantId, bookingId: leg._id, profileId: me._id, method: toCharge === 0 ? "credit" : args.method,
        amount: toCharge, creditApplied, reference: referenceFor(leg.tripCode), status: "paid",
      });
      charged += toCharge;
      creditUsed += creditApplied;
      if (leg._id !== booking._id && !tooLate) {
        // The way back is always scheduled for its own pickup time.
        await ctx.db.patch("bookings", leg._id, { status: "offering", dispatchScheduled: true });
        await ctx.scheduler.runAt(Math.max(leg.pickupAt!, Date.now()), internal.bookings.dispatchScheduledRide, { bookingId: leg._id });
      }
    }
    if (tooLate) {
      // The admin found the money only after the trip should have started: give it all back.
      let refund = NO_REFUND;
      for (const leg of legs) {
        await ctx.db.patch("bookings", leg._id, { status: "cancelled" });
        refund = addRefunds(refund, await refundRide(ctx, leg));
      }
      await notify(ctx, booking, "Booking cancelled and refunded", `We confirmed your payment too late for trip ${booking.tripCode}. We are sorry. ${refundSentence(refund)}`.trim());
      return { status: "paid" as const, reference, creditApplied: creditUsed, charged, legs: legs.length };
    }
    await dispatchPaidOutbound(ctx, booking);
    return { status: "paid" as const, reference, creditApplied: creditUsed, charged, legs: legs.length };
}

async function dispatchPaidOutbound(ctx: MutationCtx, booking: Doc<"bookings">) {

    // A charter is offered to drivers ahead of its pickup, so the tourist knows their driver in advance.
    const offerAt = booking.pickupAt === undefined ? undefined : offerFrom(booking);
    if (offerAt !== undefined && offerAt > Date.now()) {
      await ctx.db.patch("bookings", booking._id, { status: "offering", dispatchScheduled: true });
      await ctx.scheduler.runAt(offerAt, internal.bookings.dispatchScheduledRide, { bookingId: booking._id });
      await notify(ctx, booking, "Ride scheduled", "Your ride is paid. We'll look for a driver at your scheduled pickup time.");
    } else {
      await ctx.db.patch("bookings", booking._id, { status: "offering" });
      await startDispatch(ctx, booking);
    }
}

export const dispatchScheduledRide = internalMutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const booking = await ctx.db.get("bookings", bookingId);
    if (booking?.status === "offering" && booking.dispatchScheduled) {
      await ctx.db.patch("bookings", bookingId, { dispatchScheduled: false });
      await startDispatch(ctx, booking);
    }
    return null;
  },
});

/** A booked charter whose drivers all passed, or whose fitting driver was answering another offer: ask again. */
export const retryBookedCharter = internalMutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const booking = await ctx.db.get("bookings", bookingId);
    if (booking?.status === "offering" && !booking.dispatchScheduled) await offerNext(ctx, bookingId);
    return null;
  },
});

/**
 * An hour before a booked charter: the driver leaves the online rotation to get ready, and both sides are
 * reminded. Does nothing if the ride was cancelled or went to another driver meanwhile.
 */
export const bookedCharterDue = internalMutation({
  args: { bookingId: v.id("bookings"), driverId: v.id("drivers") },
  returns: v.null(),
  handler: async (ctx, { bookingId, driverId }) => {
    const booking = await ctx.db.get("bookings", bookingId);
    if (!booking || booking.status !== "accepted" || booking.driverId !== driverId || !isBookedCharter(booking)) return null;
    const driver = await ctx.db.get("drivers", driverId);
    if (!driver) return null;
    await leaveLines(ctx, booking.terminalId, driverId, localDate(Date.now()));
    await notifyDriver(ctx, driver, "Booked ride in an hour", `Pick up at ${booking.pickup} at ${manilaWhen(booking.pickupAt)}. Scan the passenger's QR to start.`, booking._id);
    await notify(ctx, booking, "Your driver is coming", `Your driver (${driver.vehicleDescription}, ${driver.plate}) picks you up at ${booking.pickup}, ${manilaWhen(booking.pickupAt)}.`);
    await dispatchWaiting(ctx, booking.terminalId);
    return null;
  },
});

/**
 * A booked charter a driver accepted: what cancelling now costs (null when the tourist cannot cancel it). Nothing when
 * the driver is `late`, whichever button the tourist uses (core cancellation.ts).
 */
async function charterCancelTerms(ctx: QueryCtx, b: Doc<"bookings">) {
  if (b.status !== "accepted" || !isBookedCharter(b) || b.requestedByResortId) return null;
  const { queue } = await configToday(ctx, b.tenantId);
  const lateAt = await lateAtFor(ctx, b);
  const late = b.driverId !== null && lateAt !== null && Date.now() >= lateAt;
  const terms = late ? { free: true, driverFee: 0, kadaoKeeps: 0, kept: 0 }
    : charterCancellation({ pickupAt: b.pickupAt, now: Date.now(), fare: b.quote.fare, bookingFee: b.quote.bookingFee }, queue);
  return { ...terms, late, freeUntil: b.pickupAt - queue.freeCancelHours * 3_600_000 };
}

/**
 * A booked charter with a driver: the tourist may ask once, free, for a different driver until
 * queue.freeCancelHours before pickup (decided 2026-12-08). Null when it does not apply.
 */
async function otherDriverTerms(ctx: QueryCtx, b: Doc<"bookings">) {
  if (b.status !== "accepted" || !isBookedCharter(b) || b.requestedByResortId || !b.driverId) return null;
  const { queue } = await configToday(ctx, b.tenantId);
  const until = b.pickupAt - queue.freeCancelHours * 3_600_000;
  const used = (b.notDriverIds?.length ?? 0) > 0;
  return { allowed: !used && Date.now() <= until, used, until };
}

export const askOtherDriver = mutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const { me, booking } = await ownBooking(ctx, bookingId);
    const terms = await otherDriverTerms(ctx, booking);
    if (!terms?.allowed || !booking.driverId || booking.pickupAt === undefined) throw new ConvexError({ code: "cannot_change_driver" });
    const driver = await ctx.db.get("drivers", booking.driverId);
    await ctx.db.patch("bookings", booking._id, {
      notDriverIds: [...(booking.notDriverIds ?? []), booking.driverId],
      ...(booking.requestedDriverId === booking.driverId ? { requestedDriverId: undefined } : {}),
    });
    await giveTripBack(ctx, booking, "We are finding you another driver for your ride. What you paid stays the same.");
    if (driver) {
      await notifyDriver(ctx, driver, "Booked ride reassigned", `The passenger asked for a different driver for the ride on ${manilaWhen(booking.pickupAt)}. It is not counted against you, and your time is free again.`, booking._id);
    }
    await audit(ctx, { tenantId: booking.tenantId, actorId: me._id, action: "booking.change_driver", entity: "bookings", entityId: booking._id });
    await offerNext(ctx, booking._id);
    return null;
  },
});

/** Tourist cancels before a driver accepts: the paid fee becomes in-app credit. */
export const expireUnassigned = internalMutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const booking = await ctx.db.get("bookings", bookingId);
    if (!booking || booking.status !== "offering" || booking.dispatchScheduled ||
        booking.dispatchDeadline === undefined || Date.now() < booking.dispatchDeadline) return null;
    await ctx.db.patch("bookings", bookingId, { status: "cancelled" });
    const refund = addRefunds(await refundRide(ctx, booking), await cancelReturnLeg(ctx, booking));
    await withdrawOffers(ctx, booking);
    await pickupCancelled(ctx, booking);
    await notify(ctx, booking, "No driver available", `The dispatch window ended without a driver. ${refundSentence(refund)}`.trim());
    await notifyActiveRoles(ctx, booking.tenantId, ["admin", "super_admin"], "Ride cancelled: no driver", `Nobody took trip ${booking.tripCode} (${booking.pickup})${booking.pickupAt ? ` for ${manilaWhen(booking.pickupAt)}` : ""}. It was cancelled and refunded.`);
    await dispatchWaiting(ctx, booking.terminalId);
    return null;
  },
});

/** What a cancel returns to the app: how much went back where. `credited` is kept for older app builds. */
const refundResult = (r: RideRefund) => ({ credited: r.toCredit, toMethod: r.toMethod, method: r.method, message: refundSentence(r) });

/** Refund to the original method by default; the tourist may take Kadao credit instead (decided 2026-12-06). */
const refundTo = v.optional(v.union(v.literal("method"), v.literal("credit")));

export const cancel = mutation({
  args: { bookingId: v.id("bookings"), refundTo },
  handler: async (ctx, args) => {
    const { me, booking } = await ownBooking(ctx, args.bookingId);
    const charterTerms = await charterCancelTerms(ctx, booking);
    if (charterTerms?.late) return await leaveLateDriver(ctx, me, booking, "cancel", args.refundTo);
    if (charterTerms) return await cancelAcceptedCharter(ctx, me, booking, charterTerms, args.refundTo);
    if (booking.status !== "pending_payment" && booking.status !== "offering") {
      throw new ConvexError({ code: "cannot_cancel", status: booking.status });
    }
    // The tourist sent a QR payment: the admin confirms (then it is refunded like any payment) or rejects it first.
    if (booking.status === "pending_payment" && await manualPaymentWaiting(ctx, booking._id)) throw new ConvexError({ code: "manual_payment_pending" });
    let refund = NO_REFUND;
    await ctx.db.patch("bookings", booking._id, { status: "cancelled" });
    if (booking.status === "offering") {
      refund = await refundRide(ctx, booking, args.refundTo);
      await withdrawOffers(ctx, booking);
      await pickupCancelled(ctx, booking);
      // The driver who held the offer is free again: give them the next waiting booking.
      await dispatchWaiting(ctx, booking.terminalId);
    }
    refund = addRefunds(refund, await cancelReturnLeg(ctx, booking, args.refundTo));
    return refundResult(refund);
  },
});

/**
 * The tourist cancels a booked charter a driver already accepted (decided 2026-12-08): free until
 * queue.freeCancelHours before pickup; later, the driver keeps queue.lateCancelPercent of the fare
 * (paid with their weekly earnings), Kadao keeps its booking fee, and the rest is refunded.
 */
async function cancelAcceptedCharter(ctx: MutationCtx, me: Doc<"profiles">, booking: Doc<"bookings">, terms: NonNullable<Awaited<ReturnType<typeof charterCancelTerms>>>, prefer: "method" | "credit" | undefined) {
  const driver = booking.driverId ? await ctx.db.get("drivers", booking.driverId) : null;
  const now = Date.now();
  await ctx.db.patch("bookings", booking._id, {
    status: "cancelled",
    ...(terms.free ? { driverId: null } : { lateCancel: { driverFee: terms.driverFee, kadaoKeeps: terms.kadaoKeeps, at: now } }),
  });
  const refund = await refundRide(ctx, booking, prefer, terms.kept);
  if (driver) {
    await notifyDriver(ctx, driver, "Booked ride cancelled", terms.free
      ? `The passenger cancelled the ride on ${manilaWhen(booking.pickupAt!)}. Your time is free again.`
      : `The passenger cancelled the ride on ${manilaWhen(booking.pickupAt!)} late. You are paid ${formatPesoExact(terms.driverFee)} with your weekly earnings.`, booking._id);
  }
  await audit(ctx, { tenantId: booking.tenantId, actorId: me._id, action: terms.free ? "booking.cancel" : "booking.cancel_late", entity: "bookings", entityId: booking._id, detail: terms.free ? undefined : `driver keeps ${terms.driverFee}, Kadao keeps ${terms.kadaoKeeps}` });
  return refundResult(refund);
}

/** When the tourist may give up on the assigned driver (null when no driver is on the way). */
async function lateAtFor(ctx: QueryCtx, b: Doc<"bookings">) {
  // A driver whose GPS was at the pickup when they said so is not late: they are waiting for the tourist.
  if (b.status !== "accepted" || b.assignedAt === undefined || b.arrivalVerified) return null;
  const tenant = await ctx.db.get("tenants", b.tenantId);
  if (!tenant) return null;
  const { config } = await settingsInForce(ctx, tenant, localDate(b.assignedAt));
  return driverLateAt({ assignedAt: b.assignedAt, pickupAt: b.pickupAt }, config.queue);
}

/**
 * P1-10: the assigned driver has not arrived by the expected time plus grace. The tourist either
 * finds another driver (the trip goes back to drivers with fresh rounds, the fee stays paid) or
 * cancels (the fee goes back to the original method, or to credit if the tourist asks). Either way the driver's trip is cancelled in their app
 * and counted against them.
 */
export const giveUpOnDriver = mutation({
  args: { bookingId: v.id("bookings"), action: v.union(v.literal("rebook"), v.literal("cancel")), refundTo },
  handler: async (ctx, { bookingId, action, refundTo: prefer }) => {
    const { me, booking } = await ownBooking(ctx, bookingId);
    const lateAt = await lateAtFor(ctx, booking);
    if (booking.status !== "accepted" || !booking.driverId || lateAt === null) throw new ConvexError({ code: "cannot_cancel", status: booking.status });
    if (Date.now() < lateAt) throw new ConvexError({ code: "driver_not_late_yet", at: lateAt });
    return await leaveLateDriver(ctx, me, booking, action, prefer);
  },
});

/** The driver is late (checked by the caller): another driver, or a full refund. */
async function leaveLateDriver(ctx: MutationCtx, me: Doc<"profiles">, booking: Doc<"bookings">, action: "rebook" | "cancel", prefer: "method" | "credit" | undefined) {
  const driver = booking.driverId ? await ctx.db.get("drivers", booking.driverId) : null;
  if (!driver) throw new ConvexError({ code: "booking_not_found" });
  let refund = NO_REFUND;
  if (action === "rebook") {
    await giveTripBack(ctx, booking, "We are offering your trip to another driver. Your booking fee stays paid.");
  } else {
    await ctx.db.patch("bookings", booking._id, { status: "cancelled", driverId: null });
    const location = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).unique();
    if (location) await ctx.db.delete("liveTripLocations", location._id);
    await pickupCancelled(ctx, booking);
    refund = addRefunds(await refundRide(ctx, booking, prefer), await cancelReturnLeg(ctx, booking, prefer));
  }
  await recordDriverStrike(ctx, booking, driver, "driver_late", me._id);
  await notifyDriver(ctx, driver, "Trip cancelled", `You did not reach ${booking.pickup} in time, so the passenger ${action === "rebook" ? "asked for another driver" : "cancelled"}. Go online again for your next trip.`, booking._id);
  if (action === "rebook") await offerNext(ctx, booking._id);
  await dispatchWaiting(ctx, booking.terminalId);
  return refundResult(refund);
}

async function present(ctx: QueryCtx, b: Doc<"bookings">) {
  const destination = b.destinationSlug
    ? await ctx.db
        .query("destinations")
        .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", b.tenantId).eq("slug", b.destinationSlug!))
        .unique()
    : null;
  const tour = b.tourId ? await ctx.db.get("tours", b.tourId) : null;
  let driver = null;
  if (b.driverId) {
    const d = await ctx.db.get("drivers", b.driverId);
    const p = d ? await ctx.db.get("profiles", d.profileId) : null;
    if (d && p) {
      driver = {
        _id: d._id, name: p.name, plate: d.plate, vehicleDescription: d.vehicleDescription,
        /** For the tourist to call or text their driver, only while the ride is on (decided 2026-12-08). */
        phone: b.status === "accepted" || b.status === "in_progress" ? p.phone : null,
        rating: d.rating, tripCount: d.tripCount, demoPortrait: d.demoPortrait ?? false,
        photoUrl: await driverPhotoUrl(ctx, d),
      };
    }
  }
  return {
    _id: b._id,
    _creationTime: b._creationTime,
    kind: b.kind,
    status: b.status,
    pickup: b.pickup,
    pickupPlace: b.pickupPlace ?? null,
    destinationSlug: b.destinationSlug,
    pickupAt: b.pickupAt ?? null,
    dispatchScheduled: b.status === "offering" && b.dispatchScheduled === true,
    destinationName: b.dropoffName ?? destination?.name ?? tour?.name ?? "",
    quote: b.quote,
    tripCode: b.tripCode,
    /** For the passenger's own QR only (this presenter serves the passenger). */
    qrSecret: b.qrSecret ?? null,
    driver,
    /** A suggested route booked as a day ride (tourId on a ride): its stops, for the tourist and the driver. */
    route: tour && b.kind === "ride" ? await routeView(ctx, tour) : null,
    tour: tour && b.kind === "tour" ? { _id: tour._id, stops: tour.stops, durationHours: tour.durationHours, cutoffTime: (await tourCutoffFor(ctx, b)) ?? tour.cutoffTime, returnFee: tour.returnFee } : null,
    overtime: b.overtime ?? null,
    extras: b.extras ?? null,
    requestedByResort: b.requestedByResortId !== undefined,
    returnOf: b.returnOf ?? null,
    charter: b.charter ?? null,
    driverLateAt: await lateAtFor(ctx, b),
    /** A booked charter with a driver: cancelling is free until `freeUntil`, then costs `kept`. */
    charterCancel: await charterCancelTerms(ctx, b),
    lateCancel: b.lateCancel ?? null,
    /** The one free switch to a different driver (booked charters): allowed until `until`. */
    otherDriver: await otherDriverTerms(ctx, b),
    requestedDriver: b.requestedDriverId !== undefined,
    arrivedAt: b.arrivedAt ?? null,
  };
}

export const get = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, args) => {
    const { booking } = await ownBooking(ctx, args.bookingId);
    const returnLeg = await returnLegOf(ctx, booking._id);
    // R-06: the tourist's reports on this trip, each with the admin's reply once it is resolved.
    const myReports = (await tripReports(ctx, booking)).map((report) => ({
      category: report.category, categoryLabel: REPORT_CATEGORIES[report.category as keyof typeof REPORT_CATEGORIES]?.label ?? report.category,
      status: report.status, reply: report.reply ?? null, at: report._creationTime,
    }));
    const payment = await ctx.db
      .query("payments")
      .withIndex("by_bookingId_and_status", (q) => q.eq("bookingId", booking._id).eq("status", "paid"))
      .first();
    return { ...(await present(ctx, booking)), payment: payment ? { method: payment.method, reference: payment.reference, recordedAt: payment._creationTime, amount: payment.amount, creditApplied: payment.creditApplied } : null, returnLeg: returnLeg ? await present(ctx, returnLeg) : null,
      spotPhoto: await bookingSpotPhoto(ctx, booking),
      /** A driver served (or let down) this booking and a kind of problem is left to report. */
      canReport: myReports.length < Object.keys(REPORT_CATEGORIES).length && (await driverToReport(ctx, booking)) !== null,
      myReports,
      /** The latest one, for older phone apps, which show a single report. */
      myReport: myReports[0] ?? null };
  },
});

const liveLocationArgs = { bookingId: v.id("bookings") };

function assertCoordinates(lat: number, lng: number) {
  if (!inServiceArea(lat, lng)) throw new ConvexError({ code: "invalid_trip_location" });
}
const trackable = (status: Doc<"bookings">["status"]) => status === "accepted" || status === "in_progress";

const livePointFor = (ctx: QueryCtx, bookingId: Id<"bookings">) =>
  ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).unique();

async function locationDriver(ctx: QueryCtx, bookingId: Id<"bookings">) {
  const profile = await requirePermission(ctx, "trip:run");
  const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).unique();
  const booking = await ctx.db.get("bookings", bookingId);
  if (!driver || !booking || booking.driverId !== driver._id || booking.tenantId !== profile.tenantId) {
    throw new ConvexError({ code: "booking_not_found" });
  }
  return { driver, booking };
}

export const updateLiveLocation = mutation({
  args: { ...liveLocationArgs, sessionId: v.optional(v.string()), lat: v.number(), lng: v.number() },
  returns: v.null(),
  handler: async (ctx, { bookingId, lat, lng, sessionId }) => {
    const { driver, booking } = await locationDriver(ctx, bookingId);
    if (driver.status !== "approved" || !trackable(booking.status)) throw new ConvexError({ code: "trip_location_unavailable" });
    assertCoordinates(lat, lng);
    if (sessionId !== undefined && !/^[a-z0-9-]{8,80}$/.test(sessionId)) throw new ConvexError({ code: "invalid_location_session" });
    const current = await livePointFor(ctx, bookingId);
    const updatedAt = Date.now();
    if (!shouldStoreRidePoint(current, sessionId, { lat, lng }, updatedAt)) return null;
    if (current) await ctx.db.patch("liveTripLocations", current._id, { driverId: driver._id, lat, lng, updatedAt, sessionId });
    else await ctx.db.insert("liveTripLocations", { bookingId, driverId: driver._id, lat, lng, updatedAt, ...(sessionId === undefined ? {} : { sessionId }) });
    return null;
  },
});

export const stopLiveLocation = mutation({
  args: { ...liveLocationArgs, sessionId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { bookingId, sessionId }) => {
    const { driver } = await locationDriver(ctx, bookingId);
    const current = await livePointFor(ctx, bookingId);
    if (current?.driverId === driver._id && current.sessionId === sessionId) await ctx.db.delete("liveTripLocations", current._id);
    return null;
  },
});

export const tripMap = query({
  args: liveLocationArgs,
  handler: async (ctx, { bookingId }) => {
    const { booking } = await ownBooking(ctx, bookingId);
    if (!trackable(booking.status)) return null;
    const current = await livePointFor(ctx, bookingId);
    return {
      status: booking.status,
      pickup: booking.pickupLocation ?? null,
      dropoff: booking.dropoffLocation ?? null,
      assignedDriverId: booking.driverId,
      driver: current && current.driverId === booking.driverId
        ? { lat: current.lat, lng: current.lng, updatedAt: current.updatedAt } : null,
    };
  },
});

const touristPointFor = (ctx: QueryCtx, bookingId: Id<"bookings">) =>
  ctx.db.query("liveTouristLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).unique();



/** The passenger shares their GPS while the driver is coming and during the trip, so the driver can find them. */
export const shareMyLocation = mutation({
  args: { ...liveLocationArgs, sessionId: v.optional(v.string()), assignedDriverId: v.optional(v.id("drivers")), lat: v.number(), lng: v.number() },
  returns: v.null(),
  handler: async (ctx, { bookingId, lat, lng, sessionId, assignedDriverId }) => {
    const { me, booking } = await ownBooking(ctx, bookingId);
    if (!trackable(booking.status) || !booking.driverId || (assignedDriverId && booking.driverId !== assignedDriverId)) throw new ConvexError({ code: "trip_location_unavailable" });
    assertCoordinates(lat, lng);
    if (sessionId !== undefined && !/^[a-z0-9-]{8,80}$/.test(sessionId)) throw new ConvexError({ code: "invalid_location_session" });
    const current = await touristPointFor(ctx, bookingId);
    const updatedAt = Date.now();
    if (!shouldStoreRidePoint(current, sessionId, { lat, lng }, updatedAt)) return null;
    if (current) await ctx.db.patch("liveTouristLocations", current._id, { lat, lng, updatedAt, sessionId });
    else await ctx.db.insert("liveTouristLocations", { bookingId, profileId: me._id, lat, lng, updatedAt, ...(sessionId === undefined ? {} : { sessionId }) });
    return null;
  },
});

export const stopSharingMyLocation = mutation({
  args: { ...liveLocationArgs, sessionId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { bookingId, sessionId }) => {
    await ownBooking(ctx, bookingId);
    const current = await touristPointFor(ctx, bookingId);
    if (current && current.sessionId === sessionId) await ctx.db.delete("liveTouristLocations", current._id);
    return null;
  },
});

/** The driver's map of their current trip: pickup, drop-off and the passenger's live position. */
export const driverTripMap = query({
  args: liveLocationArgs,
  handler: async (ctx, { bookingId }) => {
    const { booking } = await locationDriver(ctx, bookingId);
    if (!trackable(booking.status)) return null;
    const passenger = await touristPointFor(ctx, bookingId);
    return {
      status: booking.status,
      pickup: booking.pickupLocation ?? null,
      dropoff: booking.dropoffLocation ?? null,
      // The app shows it only while fresh (queries don't read the clock).
      passenger: passenger ? { lat: passenger.lat, lng: passenger.lng, at: passenger.updatedAt } : null,
    };
  },
});

export const purgeOldLiveLocations = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - 15 * 60_000;
    const old = await ctx.db.query("liveTripLocations").withIndex("by_updatedAt", (q) => q.lt("updatedAt", cutoff)).take(200);
    for (const point of old) await ctx.db.delete("liveTripLocations", point._id);
    const oldPassengers = await ctx.db.query("liveTouristLocations").withIndex("by_updatedAt", (q) => q.lt("updatedAt", cutoff)).take(200);
    for (const point of oldPassengers) await ctx.db.delete("liveTouristLocations", point._id);
    const oldRiders = await ctx.db.query("liveRiderLocations").withIndex("by_at", (q) => q.lt("at", cutoff)).take(200);
    for (const point of oldRiders) await ctx.db.delete("liveRiderLocations", point._id);
    if (old.length === 200 || oldPassengers.length === 200 || oldRiders.length === 200) await ctx.scheduler.runAfter(0, internal.bookings.purgeOldLiveLocations, {});
    return null;
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return [];
    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_touristId", (q) => q.eq("touristId", me._id))
      .order("desc")
      .take(50);
    return await Promise.all(rows.map((b) => present(ctx, b)));
  },
});

const historyStatuses = {
  upcoming: ["pending_payment", "offering", "accepted", "in_progress"],
  completed: ["completed"],
  cancelled: ["cancelled", "no_show"],
} as const;

export const history = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.union(v.literal("all"), v.literal("upcoming"), v.literal("completed"), v.literal("cancelled")),
    kind: v.union(v.literal("all"), v.literal("ride"), v.literal("tour")),
  },
  handler: async (ctx, { paginationOpts, status, kind }) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = ctx.db.query("bookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id));
    const result = await rows.filter((q) => q.and(
      status === "all" ? true : q.or(...historyStatuses[status].map((value) => q.eq(q.field("status"), value))),
      kind === "all" ? true : q.eq(q.field("kind"), kind),
    )).order("desc").paginate({ ...paginationOpts, maximumRowsRead: 100, numItems: Math.min(paginationOpts.numItems, 24) });
    return { ...result, page: await Promise.all(result.page.map((booking) => present(ctx, booking))) };
  },
});

export const creditBalance = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return 0;
    // What a checkout can use: a pending cash-out is held back.
    return spendableCredit(ctx, me._id);
  },
});
