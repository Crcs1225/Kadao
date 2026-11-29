import { quoteRide } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { optionalProfile, requirePermission, requireProfile } from "./lib/auth";
import { notify, refundToCredit, withdrawOffers } from "./lib/booking";
import { assertUnpaidLimit, cleanPickup, pickupDayFor, startDispatch, terminalForTenant, uniqueTripCode } from "./lib/bookingRules";
import { dispatchWaiting } from "./lib/dispatch";
import { appendCredit, availableCredit } from "./lib/ledger";
import { oneWayQuote, ridePlaces } from "./lib/rideRoutes";
import { fareTableFor, settingsInForce, tourCutoffFor } from "./lib/tenant";

async function ownBooking(ctx: QueryCtx, bookingId: Id<"bookings">): Promise<{ me: Doc<"profiles">; booking: Doc<"bookings"> }> {
  const me = await requireProfile(ctx);
  const booking = await ctx.db.get("bookings", bookingId);
  // Same error for "missing" and "not yours" so ids can't be probed.
  if (!booking || booking.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
  return { me, booking };
}


/**
 * D-03: create a ride booking. The quote is computed here from the fare table and settings in force;
 * the client sends only where and when. Pilot: same-day or next-day only (advance booking is Phase 2).
 */
export const createRide = mutation({
  args: {
    destinationSlug: v.string(),
    pickup: v.string(),
    pickupPlace: v.optional(v.string()),
    expectedQuote: v.optional(v.object({ fareTableVersion: v.number(), settingsVersion: v.number() })),
    pickupAt: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const now = Date.now();
    const pickupAt = args.pickupAt ?? now;
    const pickupDay = pickupDayFor(pickupAt, now);

    await assertUnpaidLimit(ctx, me._id);

    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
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

    const terminal = await terminalForTenant(ctx, tenant._id);

    return await ctx.db.insert("bookings", {
      tenantId: tenant._id,
      touristId: me._id,
      terminalId: terminal._id,
      kind: "ride",
      status: "pending_payment",
      pickup: origin?.name ?? cleanPickup(args.pickup),
      ...(origin && destination ? { pickupPlace: origin.id, dropoffName: destination.name } : {}),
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
      tripCode: await uniqueTripCode(ctx),
    });
  },
});

/** An unpaid booking can be paid until this long after its pickup time ("now" rides: after booking). */
export const UNPAID_EXPIRY_MS = 30 * 60 * 1000;

/**
 * Demo checkout: pays the booking fee (never the fare — that is cash to the driver).
 * Credit is applied first. `simulateFailure` lets the demo show a failed payment.
 * Phase 1 replaces this with the payment aggregator + webhook.
 */
export const payBookingFee = mutation({
  args: {
    bookingId: v.id("bookings"),
    method: v.union(v.literal("gcash"), v.literal("maya")),
    simulateFailure: v.optional(v.boolean()),
    /** Pay with credit only (the app's automatic checkout): never charge the method instead. */
    creditOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { me, booking } = await ownBooking(ctx, args.bookingId);
    if (booking.status !== "pending_payment") throw new ConvexError({ code: "already_paid" });
    // Paying hours later would send a driver to a pickup time that is long past (and an old quote).
    if (Date.now() > (booking.pickupAt ?? booking._creationTime) + UNPAID_EXPIRY_MS) throw new ConvexError({ code: "booking_expired" });

    const fee = booking.quote.bookingFee + booking.quote.deposit;
    const credit = await availableCredit(ctx, me._id);
    const creditApplied = Math.min(credit, fee);
    const toCharge = fee - creditApplied;
    // The credit was spent elsewhere since the app checked: nothing is written, the tourist chooses again.
    if (args.creditOnly && toCharge > 0) throw new ConvexError({ code: "credit_insufficient" });
    const reference = `DEMO-${args.method.toUpperCase()}-${booking.tripCode}`;

    if (args.simulateFailure && toCharge > 0) {
      await ctx.db.insert("payments", { tenantId: booking.tenantId, bookingId: booking._id, profileId: me._id, method: args.method, amount: toCharge, creditApplied: 0, reference, status: "failed" });
      return { status: "failed" as const };
    }

    if (creditApplied > 0) {
      await appendCredit(ctx, { tenantId: booking.tenantId, profileId: me._id, kind: "debit_checkout", amount: creditApplied, ref: booking._id }, credit);
    }
    await ctx.db.insert("payments", {
      tenantId: booking.tenantId,
      bookingId: booking._id,
      profileId: me._id,
      method: toCharge === 0 ? "credit" : args.method,
      amount: toCharge,
      creditApplied,
      reference,
      status: "paid",
    });
    if (booking.pickupAt !== undefined && booking.pickupAt > Date.now()) {
      await ctx.db.patch("bookings", booking._id, { status: "offering", dispatchScheduled: true });
      await ctx.scheduler.runAt(booking.pickupAt, internal.bookings.dispatchScheduledRide, { bookingId: booking._id });
      await notify(ctx, booking, "Ride scheduled", "Your booking fee is paid. We'll look for a TODA driver at your scheduled pickup time.");
    } else {
      await ctx.db.patch("bookings", booking._id, { status: "offering" });
      await startDispatch(ctx, booking);
    }
    return { status: "paid" as const, reference, creditApplied, charged: toCharge };
  },
});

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

/** Tourist cancels before a driver accepts: the paid fee becomes in-app credit. */
export const cancel = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, args) => {
    const { booking } = await ownBooking(ctx, args.bookingId);
    if (booking.status !== "pending_payment" && booking.status !== "offering") {
      throw new ConvexError({ code: "cannot_cancel", status: booking.status });
    }
    let credited = 0;
    await ctx.db.patch("bookings", booking._id, { status: "cancelled" });
    if (booking.status === "offering") {
      credited = await refundToCredit(ctx, booking);
      await withdrawOffers(ctx, booking);
      // The driver who held the offer is free again: give them the next waiting booking.
      await dispatchWaiting(ctx, booking.terminalId);
    }
    return { credited };
  },
});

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
        rating: d.rating, tripCount: d.tripCount, demoPortrait: d.demoPortrait ?? false,
        photoUrl: d.photoId ? await ctx.storage.getUrl(d.photoId) : null,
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
    driver,
    tour: tour ? { _id: tour._id, stops: tour.stops, durationHours: tour.durationHours, cutoffTime: (await tourCutoffFor(ctx, b)) ?? tour.cutoffTime, returnFee: tour.returnFee } : null,
    overtime: b.overtime ?? null,
    requestedByResort: b.requestedByResortId !== undefined,
  };
}

export const get = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, args) => {
    const { booking } = await ownBooking(ctx, args.bookingId);
    const payment = await ctx.db
      .query("payments")
      .withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id))
      .filter((q) => q.eq(q.field("status"), "paid"))
      .first();
    return { ...(await present(ctx, booking)), payment: payment ? { method: payment.method, reference: payment.reference, recordedAt: payment._creationTime, amount: payment.amount, creditApplied: payment.creditApplied } : null };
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
    return availableCredit(ctx, me._id);
  },
});
