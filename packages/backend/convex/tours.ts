import { formatPeso, overtimeCharge } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internalMutation, mutation } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { notify } from "./lib/booking";
import { assertUnpaidLimit, cleanPickup, pickupDayFor, dispatchAreaFor, uniqueTripCode, newTripSecret } from "./lib/bookingRules";
import { settingsInForce, settingsVersionOf, requireOpenService } from "./lib/tenant";
import { rateCardFor } from "./rideRates";
import { localDate } from "./lib/time";
import { requireInTown } from "./lib/town";

/**
 * D-07: book a tour package. The package price is cash to the driver; the tour service fee is paid
 * online. The booking is offered through the tour rotation (separate line from rides).
 * Retired 2026-12-11: packages are no longer sold; they are suggested routes for half-day and whole-day rides
 * (bookings.createCharter with routeId). Kept internal for the tests of tours booked before.
 */
export const book = internalMutation({
  args: { tourId: v.id("tours"), pickup: v.string(), pickupAt: v.union(v.number(), v.null()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "tours");
    // The driver must be able to reach the tourist, as for rides.
    if (!me.phone) throw new ConvexError({ code: "phone_required" });
    const tour = await ctx.db.get("tours", args.tourId);
    requireInTown(tour, me, "unknown_tour");
    const now = Date.now();
    const pickupAt = args.pickupAt ?? now;
    const pickupDay = pickupDayFor(pickupAt, now);
    const pickup = cleanPickup(args.pickup);
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    await assertUnpaidLimit(ctx, me._id, (await settingsInForce(ctx, tenant, localDate(now))).config.queue);
    const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, pickupDay);
    const { version: rateVersion } = await rateCardFor(ctx, tenant._id);
    const fee = config.fees.tourServiceFee;
    const terminal = await dispatchAreaFor(ctx, tenant._id);

    return await ctx.db.insert("bookings", {
      tenantId: tenant._id,
      touristId: me._id,
      terminalId: terminal._id,
      kind: "tour",
      status: "pending_payment",
      pickup,
      ...(args.pickupAt !== null ? { pickupAt } : {}),
      destinationSlug: null,
      tourId: tour._id,
      quote: {
        fare: tour.price,
        bookingFee: fee,
        deposit: 0,
        total: tour.price + fee,
        driverShare: tour.price,
        platformShare: fee,
        fareTableVersion: rateVersion,
        settingsVersion,
      },
      driverId: null,
      tripCode: await uniqueTripCode(ctx, tenant._id),
      qrSecret: newTripSecret(),
    });
  },
});

/**
 * D-07: the driver adds time past the cutoff (and optionally one more stop). Nothing is charged
 * until the tourist confirms; a new proposal replaces one the tourist has not answered or declined.
 */
export const proposeOvertime = mutation({
  args: { bookingId: v.id("bookings"), minutesPastCutoff: v.number(), extraStop: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "trip:run");
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!driver || !booking || booking.driverId !== driver._id) throw new ConvexError({ code: "booking_not_found" });
    if (booking.kind !== "tour" || booking.status !== "in_progress") throw new ConvexError({ code: "overtime_not_allowed" });
    if (booking.overtime?.status === "confirmed") throw new ConvexError({ code: "overtime_already_confirmed" });
    const minutes = args.minutesPastCutoff;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 6 * 60) throw new ConvexError({ code: "invalid_overtime" });
    const extraStop = args.extraStop?.trim() || null;
    if (extraStop && extraStop.length > 80) throw new ConvexError({ code: "invalid_overtime" });

    const tour = booking.tourId ? await ctx.db.get("tours", booking.tourId) : null;
    const tenant = await ctx.db.get("tenants", booking.tenantId);
    if (!tour || !tenant) throw new ConvexError({ code: "unknown_tour" });
    // The rate and cutoff the tourist booked with, not whatever is in force today.
    const config = await settingsVersionOf(ctx, tenant, booking.quote.settingsVersion);
    const amount = overtimeCharge(minutes, config, tour.returnFee);
    const cutoff = config.tours.cutoffTime;
    // Strictly increasing, so a tourist's answer is tied to the exact proposal they saw.
    const proposedAt = Math.max(Date.now(), (booking.overtime?.proposedAt ?? 0) + 1);

    await ctx.db.patch("bookings", booking._id, { overtime: { minutesPastCutoff: minutes, extraStop, amount, status: "proposed", proposedAt } });
    await ctx.db.insert("tripEvents", { tenantId: booking.tenantId, bookingId: booking._id, driverId: driver._id, clientEventId: `overtime:${booking._id}:${Date.now()}`, type: "overtime_requested", occurredAt: Date.now(), minutes });
    const peso = formatPeso;
    await notify(
      ctx,
      booking,
      "Confirm extra time?",
      `Your driver asks for ${minutes} min past the ${cutoff} cutoff${extraStop ? ` and a stop at ${extraStop}` : ""}: ${peso(amount)} cash. Open your trip to confirm or decline.`,
    );
    return null;
  },
});

/**
 * D-07: the tourist confirms or declines proposed overtime. A declined proposal records no charge.
 * `proposedAt` names the proposal on the tourist's screen: if the driver replaced it meanwhile,
 * the answer is refused so the tourist never approves an amount they did not see.
 */
export const respondOvertime = mutation({
  args: { bookingId: v.id("bookings"), proposedAt: v.number(), accept: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || booking.touristId !== me._id) throw new ConvexError({ code: "booking_not_found" });
    if (!booking.overtime || booking.overtime.status !== "proposed" || booking.status !== "in_progress") {
      throw new ConvexError({ code: "no_overtime_to_confirm" });
    }
    if (booking.overtime.proposedAt !== args.proposedAt) throw new ConvexError({ code: "overtime_changed" });
    await ctx.db.patch("bookings", booking._id, { overtime: { ...booking.overtime, status: args.accept ? "confirmed" : "declined" } });
    if (args.accept) {
      await ctx.db.insert("tripEvents", { tenantId: booking.tenantId, bookingId: booking._id, driverId: booking.driverId ?? undefined, clientEventId: `overtime-ok:${booking._id}:${Date.now()}`, type: "overtime_confirmed", occurredAt: Date.now(), minutes: booking.overtime.minutesPastCutoff });
    }
    return null;
  },
});
