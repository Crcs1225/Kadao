import { atPickup, can, MISSED_SCAN_WARNING, driverCancelCounts, driverFeeShareOf, papersAllowOffers, papersStatus, remainingSkips, normalTripCode, tripCodeCheck } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requirePermission, requireProfile } from "./lib/auth";
import { audit } from "./lib/audit";
import { dispatchAreaFor } from "./lib/bookingRules";
import { cleanDriverDetails, driverDetailsArgs } from "./lib/driverDetails";
import { cancelReturnLeg, confirmedExtras, notify, refundSentence } from "./lib/booking";
import {
  acceptOffer,
  activeBookingForDriver,
  answered,
  dispatchWaiting,
  giveTripBack,
  joinLines,
  leaveLines,
  notifyDriver,
  offerNext,
  openOfferForDriver,
  passOffer,
  queueDoc,
  requireOpenOfferWindow,
  upcomingCharters,
} from "./lib/dispatch";
import { configToday, fareTableFor, settingsInForce, tourCutoffFor } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";
import { notifyActiveRoles } from "./lib/notify";
import { notifyBooking } from "./lib/notifications";
import { chargeResortForPickup } from "./lib/resortPickup";
import { requireInTown } from "./lib/town";
import { routeView } from "./lib/routes";
import { recordDriverStrike } from "./lib/reliability";

// ───────────────────────── helpers ─────────────────────────

/** The signed-in driver. Only approved drivers may use the queue (P1-02). */
async function requireDriver(ctx: QueryCtx) {
  const profile = await requirePermission(ctx, "offer:respond");
  const driver = await ctx.db
    .query("drivers")
    .withIndex("by_profileId", (q) => q.eq("profileId", profile._id))
    .unique();
  if (!driver) throw new ConvexError({ code: "not_a_driver" });
  if (driver.status !== "approved") throw new ConvexError({ code: "driver_not_approved", status: driver.status });
  return { profile, driver };
}

/** Like requireDriver, but a driver suspended mid-trip may still end the trip under way. */
async function requireDriverFinishingTrip(ctx: QueryCtx) {
  const profile = await requirePermission(ctx, "offer:respond");
  const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).unique();
  if (!driver) throw new ConvexError({ code: "not_a_driver" });
  if (driver.status !== "approved" && driver.status !== "suspended") throw new ConvexError({ code: "driver_not_approved", status: driver.status });
  return { profile, driver };
}

/** The town's dispatch area (one per tenant), or null before the first booking or driver going online. */
async function areaOf(ctx: QueryCtx, tenantId: Id<"tenants">) {
  return await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).first();
}

/** A rotation's online drivers; empty while the dispatch area does not exist yet. */
async function lineOf(ctx: QueryCtx, area: Doc<"terminals"> | null, rotation: "ride" | "tour") {
  const empty = { line: [] as Id<"drivers">[], skipsUsed: {} as Record<string, number>, skipsDate: "" };
  if (!area) return empty;
  return (await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) => q.eq("terminalId", area._id).eq("rotation", rotation)).unique()) ?? empty;
}

async function bookingSummary(ctx: QueryCtx, b: Doc<"bookings">) {
  const destination = b.destinationSlug
    ? await ctx.db
        .query("destinations")
        .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", b.tenantId).eq("slug", b.destinationSlug!))
        .unique()
    : null;
  const tour = b.tourId ? await ctx.db.get("tours", b.tourId) : null;
  const tourist = await ctx.db.get("profiles", b.touristId);
  return {
    bookingId: b._id,
    kind: b.kind,
    status: b.status,
    pickup: b.pickup,
    destinationName: b.dropoffName ?? destination?.name ?? tour?.name ?? "",
    fare: b.quote.fare,
    /** Private charter: the tourist paid everything online; Kadao pays the driver's share out. */
    prepaid: b.quote.prepaid === true,
    feeShare: driverFeeShareOf(b.quote),
    charter: b.charter ? { vehicle: b.charter.vehicle, tripType: b.charter.tripType, km: b.charter.km, hours: b.charter.hours ?? null, returnAt: b.charter.returnAt ?? null, pickupAt: b.pickupAt ?? null } : null,
    // Drivers see the tourist's first name only (privacy).
    touristFirstName: tourist?.name.split(" ")[0] ?? "Tourist",
    /** The tourist's mobile, for the assigned driver to call or text, only while the ride is on (decided 2026-12-08). */
    touristPhone: b.status === "accepted" || b.status === "in_progress" ? tourist?.phone ?? null : null,
    arrivedAt: b.arrivedAt ?? null,
    /** Kadao started it (the passenger's phone was off): the driver ends it without a scan. */
    startedByAdmin: b.startedByAdmin ?? false,
    route: tour && b.kind === "ride" ? await routeView(ctx, tour) : null,
    tour: tour && b.kind === "tour" ? { stops: tour.stops, cutoffTime: (await tourCutoffFor(ctx, b)) ?? tour.cutoffTime, durationHours: tour.durationHours } : null,
    /** Cash the driver collects at the end, as `endTrip` expects it in `cashShown`. */
    cashDue: cashFor(b),
    overtime: b.overtime ?? null,
    extras: b.extras ?? null,
    /** The rates for extras saved with the booking (none on a boat: its price is fixed). */
    extraRates: b.charter && b.charter.vehicle !== "boat" ? { waitingFreeMinutes: b.charter.waitingFreeMinutes ?? null, waitingPerHour: b.charter.waitingPerHour ?? null, overtimePerHour: b.charter.overtimePerHour ?? null, extraKm: b.charter.extraKm ?? null, includedKm: b.charter.includedKm ?? null } : null,
  };
}

/** Cash the driver collects: a cash fare, plus tour overtime or charter extras the tourist confirmed. */
export const cashFor = (b: Doc<"bookings">) => (b.quote.prepaid ? 0 : b.quote.fare) + confirmedExtras(b);

async function driverCard(ctx: QueryCtx, driverId: Id<"drivers">) {
  const d = await ctx.db.get("drivers", driverId);
  const p = d ? await ctx.db.get("profiles", d.profileId) : null;
  return { driverId, name: p?.name ?? "?", plate: d?.plate ?? "", hasSmartphone: d?.hasSmartphone ?? true, vehicleDescription: d?.vehicleDescription ?? "" };
}

async function checkInDriver(ctx: MutationCtx, driver: Doc<"drivers">, today: string) {
  if (await activeBookingForDriver(ctx, driver._id)) throw new ConvexError({ code: "on_a_trip" });
  // R-07: expired license or OR/CR: show the renewed papers to Kadao first.
  if (!papersAllowOffers(driver.papers, today)) throw new ConvexError({ code: "papers_expired" });
  const terminal = await dispatchAreaFor(ctx, driver.tenantId);
  const ride = await queueDoc(ctx, terminal._id, "ride");
  if (!ride.line.includes(driver._id) || driver.dutyStartedAt === undefined) {
    await ctx.db.patch("drivers", driver._id, { dutyStartedAt: Date.now() });
  }
  await answered(ctx, driver._id);
  await joinLines(ctx, terminal._id, driver._id, today);
  await dispatchWaiting(ctx, terminal._id);
}

async function checkOutDriver(ctx: MutationCtx, driver: Doc<"drivers">, today: string, releaseOffer = false) {
  const offer = await openOfferForDriver(ctx, driver._id);
  if (offer && !releaseOffer) throw new ConvexError({ code: "respond_to_offer_first" });
  const terminal = await areaOf(ctx, driver.tenantId);
  if (terminal) await leaveLines(ctx, terminal._id, driver._id, today);
  if (offer) {
    await ctx.db.patch("offers", offer._id, { response: "expired" });
    await offerNext(ctx, offer.bookingId);
  }
  if (terminal) await dispatchWaiting(ctx, terminal._id);
}

export const serverTime = mutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    await requireProfile(ctx);
    return Date.now();
  },
});

// ───────────────────────── driver ─────────────────────────

export const checkIn = mutation({
  args: { terminalCode: v.string() },
  returns: v.null(),
  handler: async (ctx) => {
    await requireDriver(ctx);
    throw new ConvexError({ code: "driver_update_required" });
  },
});

/** Replaced by goOnline (no terminal code since private charters, 2026-12-07); old app builds are told to update. */
export const checkInWithCode = mutation({
  args: { terminalCode: v.string() },
  returns: v.null(),
  handler: async (ctx) => {
    await requireDriver(ctx);
    throw new ConvexError({ code: "driver_update_required" });
  },
});

/** The driver goes online: they join the rotation for rides due now and receive offers in turn. */
export const goOnline = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const { driver } = await requireDriver(ctx);
    await checkInDriver(ctx, driver, localDate(Date.now()));
    if (driver.terminalCodeAttempts) await ctx.db.patch("drivers", driver._id, { terminalCodeAttempts: undefined });
    return null;
  },
});

export const checkOut = mutation({
  args: { releaseOffer: v.optional(v.boolean()) },
  handler: async (ctx, { releaseOffer }) => {
    const { driver } = await requireDriver(ctx);
    await checkOutDriver(ctx, driver, localDate(Date.now()), releaseOffer);
    return null;
  },
});

export const respond = mutation({
  args: { offerId: v.id("offers"), accept: v.boolean() },
  handler: async (ctx, args) => {
    const { driver } = await requireDriver(ctx);
    const offer = await ctx.db.get("offers", args.offerId);
    if (!offer || offer.driverId !== driver._id) throw new ConvexError({ code: "offer_not_found" });
    if (args.accept) {
      await acceptOffer(ctx, offer, null);
    } else {
      requireOpenOfferWindow(offer);
      await passOffer(ctx, offer, "declined");
    }
    return null;
  },
});

/** Scheduler target: the accept window ran out. No-op if the driver already answered. */
export const expireOffer = internalMutation({
  args: { offerId: v.id("offers") },
  handler: async (ctx, args) => {
    const offer = await ctx.db.get("offers", args.offerId);
    if (!offer || offer.response !== null) return null;
    // A booked ride offered outside the rotation may come while the driver is off: no check-out for missing it.
    if (!offer.advance) await checkOutIfAway(ctx, offer);
    await passOffer(ctx, offer, "expired");
    return null;
  },
});

/**
 * A driver who leaves several offers in a row unanswered (phone off or away) is
 * set offline, so tourists stop waiting on them. No penalty: they go online again when ready.
 */
async function checkOutIfAway(ctx: MutationCtx, offer: Doc<"offers">) {
  const driver = await ctx.db.get("drivers", offer.driverId);
  if (!driver) return;
  const tenant = await ctx.db.get("tenants", driver.tenantId);
  if (!tenant) return;
  const { config } = await settingsInForce(ctx, tenant, localDate(Date.now()));
  const missed = (driver.missedOffers ?? 0) + 1;
  if (missed < config.queue.missedOffersBeforeCheckout) {
    await ctx.db.patch("drivers", driver._id, { missedOffers: missed });
    return;
  }
  await ctx.db.patch("drivers", driver._id, { missedOffers: 0 });
  const terminal = await areaOf(ctx, driver.tenantId);
  if (terminal) await leaveLines(ctx, terminal._id, driver._id, localDate(Date.now()));
  await notifyDriver(ctx, driver, "You are offline", `You did not answer ${missed} offers in a row, so we set you offline. Go online again when you are ready for trips.`);
}

export async function ownTrip(ctx: QueryCtx, bookingId: Id<"bookings">, finishing = false) {
  const { driver } = finishing ? await requireDriverFinishingTrip(ctx) : await requireDriver(ctx);
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking || booking.driverId !== driver._id) throw new ConvexError({ code: "booking_not_found" });
  return { driver, booking };
}

async function recordEvent(ctx: MutationCtx, booking: Doc<"bookings">, clientEventId: string, type: "trip_started" | "trip_ended", occurredAt: number) {
  const dup = await ctx.db
    .query("tripEvents")
    .withIndex("by_clientEventId", (q) => q.eq("clientEventId", clientEventId))
    .first();
  if (dup) throw new ConvexError({ code: "event_id_already_used" });
  await ctx.db.insert("tripEvents", {
    tenantId: booking.tenantId,
    bookingId: booking._id,
    driverId: booking.driverId ?? undefined,
    clientEventId,
    type,
    occurredAt,
    minutes: null,
  });
}

/** Trip codes are 4 characters: after this many wrong tries the booking refuses codes for a while. */
export const MAX_TRIP_CODE_ATTEMPTS = 5;
const TRIP_CODE_LOCK_MS = 10 * 60 * 1000;

const startResult = v.union(v.null(), v.object({ wrongTripCode: v.object({ attemptsLeft: v.number(), lockedUntil: v.union(v.number(), v.null()) }) }));

/** `at`: when the driver did it, if that was before now (saved on the phone without signal). */
/**
 * How the ride was confirmed (decided 2026-12-21): the driver app scans the passenger's QR, whose hidden secret proves
 * the scan; at drop-off a passenger who already left can be marked as such. Trips the dispatcher runs by phone for a
 * driver without the app are exempt ("assisted"). Rides booked before the secret existed have none and keep the code.
 */
export type RideScan = { secret?: string; passengerLeft?: boolean } | "assisted";

function requireStartScan(booking: Doc<"bookings">, scan: RideScan) {
  if (scan !== "assisted" && booking.status === "accepted" && booking.qrSecret !== undefined && scan.secret !== booking.qrSecret) {
    throw new ConvexError({ code: "trip_scan_required" });
  }
}

export async function startAssignedTrip(ctx: MutationCtx, booking: Doc<"bookings">, tripCode: string, clientEventId: string, scan: RideScan, at = Date.now()) {
  if (booking.status === "in_progress") return null;
  requireStartScan(booking, scan);
  if (booking.status !== "accepted") throw new ConvexError({ code: "cannot_start", status: booking.status });
  const now = Date.now();
  if (booking.tripCodeLockedUntil !== undefined && booking.tripCodeLockedUntil > now) {
    throw new ConvexError({ code: "trip_code_locked", until: booking.tripCodeLockedUntil });
  }
  if (normalTripCode(tripCode) !== booking.tripCode) {
    // Returned, not thrown: a thrown error would roll back the count. The apps show it as an error.
    const failures = (booking.tripCodeFailures ?? 0) + 1;
    if (failures < MAX_TRIP_CODE_ATTEMPTS) {
      await ctx.db.patch("bookings", booking._id, { tripCodeFailures: failures });
      return { wrongTripCode: { attemptsLeft: MAX_TRIP_CODE_ATTEMPTS - failures, lockedUntil: null } };
    }
    const lockedUntil = now + TRIP_CODE_LOCK_MS;
    await ctx.db.patch("bookings", booking._id, { tripCodeFailures: 0, tripCodeLockedUntil: lockedUntil });
    await notify(ctx, booking, "Wrong trip codes entered", "A wrong trip code was entered several times for your booking. Only show your code to the driver assigned in the app.");
    return { wrongTripCode: { attemptsLeft: 0, lockedUntil } };
  }
  await recordEvent(ctx, booking, clientEventId, "trip_started", at);
  await ctx.db.patch("bookings", booking._id, { status: "in_progress", tripCodeFailures: 0 });
  await notify(ctx, booking, "Trip started", "Enjoy your ride! Use SOS if you need help.");
  return null;
}

export async function endAssignedTrip(ctx: MutationCtx, booking: Doc<"bookings">, driver: Doc<"drivers">, clientEventId: string, cashShown: number | undefined, scan: RideScan, at = Date.now()) {
  if (booking.status === "completed") return null;
  if (booking.status !== "in_progress") throw new ConvexError({ code: "cannot_end", status: booking.status });
  // The drop-off scan; a passenger who already left does not cost the driver the ride, but it is recorded and told.
  const withoutScan = scan !== "assisted" && booking.qrSecret !== undefined && scan.secret !== booking.qrSecret;
  if (withoutScan && !scan.passengerLeft) throw new ConvexError({ code: "drop_off_scan_required" });
  // The cash confirmed must be the amount owed now (the tourist may have just confirmed overtime).
  if (cashShown !== undefined && cashShown !== cashFor(booking)) throw new ConvexError({ code: "cash_amount_changed", amount: cashFor(booking) });
  await recordEvent(ctx, booking, clientEventId, "trip_ended", at);
  await ctx.db.patch("bookings", booking._id, { status: "completed", finishedAt: at });
  await chargeResortForPickup(ctx, { ...booking, status: "completed" });
  const location = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).unique();
  if (location) await ctx.db.delete("liveTripLocations", location._id);
  // Started by an admin because the passenger's phone was off: no scan is possible, so it does not count.
  const missedScan = withoutScan && !booking.startedByAdmin;
  const missed = (driver.missedDropOffScans ?? 0) + (missedScan ? 1 : 0);
  await ctx.db.patch("drivers", driver._id, { tripCount: driver.tripCount + 1, ...(missedScan ? { missedDropOffScans: missed } : {}) });
  if (missedScan) {
    await ctx.db.patch("bookings", booking._id, { endedWithoutScan: true });
    const person = await ctx.db.get("profiles", driver.profileId);
    await notifyActiveRoles(ctx, booking.tenantId, ["admin", "super_admin"], "Ride ended without drop-off scan",
      `${person?.name ?? "A driver"} (${driver.plate}) ended trip ${booking.tripCode} saying the passenger had already left. ${missed} ride${missed === 1 ? "" : "s"} ended without a scan so far.`);
    if (person && missed >= MISSED_SCAN_WARNING) {
      await notifyBooking(ctx, booking.tenantId, person._id, "Scan every passenger at drop-off", `You have ended ${missed} rides without scanning the passenger's QR. Scan it before they leave: drivers who keep skipping scans may be paused.`);
    }
    if (person) await audit(ctx, { tenantId: booking.tenantId, actorId: person._id, action: "trip.ended_without_scan", entity: "bookings", entityId: booking._id });
  }
  await notify(ctx, booking, "Trip completed", booking.quote.prepaid
    ? "Thanks for riding with Kadao! You can now rate your trip."
    : "Your driver confirmed receipt of the cash fare. Thanks for riding with Kadao! You can now rate your trip.");
  await dispatchWaiting(ctx, booking.terminalId);
  return null;
}

/**
 * The driver is at the pickup: the tourist is alerted (on their phone when they have the app). Only for
 * the ride the driver is serving now (a booked ride from an hour before pickup); saying it twice does nothing.
 */
export const markArrived = mutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const { booking, driver } = await ownTrip(ctx, bookingId);
    if (booking.arrivedAt !== undefined) return null;
    const active = await activeBookingForDriver(ctx, driver._id);
    if (booking.status !== "accepted" || active?._id !== booking._id) throw new ConvexError({ code: "cannot_mark_arrived" });
    const now = Date.now();
    const point = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).unique();
    const verified = !!point && point.driverId === driver._id && now - point.updatedAt < 5 * 60_000 && !!booking.pickupLocation && atPickup(point, booking.pickupLocation);
    await ctx.db.patch("bookings", booking._id, { arrivedAt: now, ...(verified ? { arrivalVerified: true } : {}) });
    const profile = await ctx.db.get("profiles", driver.profileId);
    const who = profile ? profile.name.split(/\s+/)[0] : "Your driver";
    await notify(ctx, booking, "Your driver has arrived", `${who} is waiting at ${booking.pickup}${driver.plate ? ` (plate ${driver.plate})` : ""}. Show your ride QR to start (trip code ${booking.tripCode}).`);
    return null;
  },
});

/** Start the trip by entering (or scanning) the tourist's trip code. */
export const startTrip = mutation({
  args: { bookingId: v.id("bookings"), tripCode: v.string(), clientEventId: v.string(), secret: v.optional(v.string()) },
  returns: startResult,
  handler: async (ctx, args) => {
    const { booking } = await ownTrip(ctx, args.bookingId);
    return await startAssignedTrip(ctx, booking, args.tripCode, args.clientEventId, { secret: args.secret });
  },
});

/**
 * Rides whose driver should be with the passenger now, not started yet: an admin can start one when the passenger's
 * phone cannot show the QR (decided 2026-12-23).
 */
export const waitingToStart = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const rides = await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "accepted")).take(200);
    const rows = [];
    for (const b of rides) {
      const driver = b.driverId ? await ctx.db.get("drivers", b.driverId) : null;
      if (!driver || (await activeBookingForDriver(ctx, driver._id))?._id !== b._id) continue;
      const [person, tourist] = await Promise.all([ctx.db.get("profiles", driver.profileId), ctx.db.get("profiles", b.touristId)]);
      rows.push({
        _id: b._id, tripCode: b.tripCode, pickup: b.pickup, destination: (await bookingSummary(ctx, b)).destinationName,
        pickupAt: b.pickupAt ?? null, arrivedAt: b.arrivedAt ?? null, arrivalVerified: b.arrivalVerified ?? false,
        driver: { name: person?.name ?? "Driver", phone: person?.phone ?? null, plate: driver.plate },
        passenger: { name: tourist?.name ?? "Passenger", phone: tourist?.phone ?? null },
      });
    }
    return rows.sort((a, z) => (a.pickupAt ?? 0) - (z.pickupAt ?? 0));
  },
});

/** The admin spoke with the driver and the passenger: the ride starts without the QR. Both are told, and it is in the activity log. */
export const startTripByAdmin = mutation({
  args: { bookingId: v.id("bookings"), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const booking = await ctx.db.get("bookings", args.bookingId);
    requireInTown(booking, me, "booking_not_found");
    if (booking.status === "in_progress") return null;
    const driver = booking.driverId ? await ctx.db.get("drivers", booking.driverId) : null;
    if (booking.status !== "accepted" || !driver) throw new ConvexError({ code: "cannot_start", status: booking.status });
    if (booking.touristId === me._id || driver.profileId === me._id) throw new ConvexError({ code: "own_payment" });
    if ((await activeBookingForDriver(ctx, driver._id))?._id !== booking._id) throw new ConvexError({ code: "not_at_pickup_time" });
    const note = args.note.trim();
    if (note.length < 3 || note.length > 500) throw new ConvexError({ code: "invalid_decision_note" });
    await recordEvent(ctx, booking, `admin_start:${booking._id}`, "trip_started", Date.now());
    await ctx.db.patch("bookings", booking._id, { status: "in_progress", tripCodeFailures: 0, startedByAdmin: true });
    await notify(ctx, booking, "Trip started by Kadao", "Kadao started your ride because your phone could not show the QR. If you are not in this ride, contact Kadao support now.");
    await notifyDriver(ctx, driver, "Trip started by Kadao", `Trip ${booking.tripCode} is started. No scan is needed at drop-off: tap Passenger already left when they get off. It does not count on your record.`);
    await audit(ctx, { tenantId: booking.tenantId, actorId: me._id, action: "trip.started_by_admin", entity: "bookings", entityId: booking._id, detail: note });
    return null;
  },
});

const noShowArgs = { bookingId: v.id("bookings"), lat: v.number(), lng: v.number() };

async function closeNoShow(ctx: MutationCtx, booking: Doc<"bookings">, actorId: Id<"profiles">, lat: number, lng: number, atPlace: boolean) {
  if (booking.status === "no_show") return null;
  if (booking.status !== "accepted") throw new ConvexError({ code: "cannot_mark_no_show" });
  const accepted = booking.assignedAt === undefined
    ? await ctx.db.query("offers").withIndex("by_bookingId_and_response", (q) =>
        q.eq("bookingId", booking._id).eq("response", "accepted")).order("desc").first()
    : null;
  const readyAt = Math.max(booking.pickupAt ?? 0, booking.assignedAt ?? accepted?._creationTime ?? booking._creationTime);
  // Waiting time at the pickup (Q15), a tenant setting.
  const { queue } = await configToday(ctx, booking.tenantId);
  if (Date.now() < readyAt + queue.noShowWaitMinutes * 60_000) throw new ConvexError({ code: "no_show_wait" });
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new ConvexError({ code: "invalid_trip_location" });
  }
  // The driver is paid for a no-show, so they must really be at the pickup.
  if (atPlace && booking.pickupLocation && !atPickup({ lat, lng }, booking.pickupLocation)) throw new ConvexError({ code: "not_at_pickup" });
  await ctx.db.patch("bookings", booking._id, { status: "no_show", noShowLocation: { lat, lng }, finishedAt: Date.now() });
  await chargeResortForPickup(ctx, { ...booking, status: "no_show" });
  const location = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).unique();
  if (location) await ctx.db.delete("liveTripLocations", location._id);
  await audit(ctx, { tenantId: booking.tenantId, actorId, action: "trip.no_show", entity: "bookings", entityId: booking._id });
  // The way back of a two-way ride is not used either: it is cancelled and its fee given back.
  const back = await cancelReturnLeg(ctx, booking);
  const backNote = refundSentence(back);
  await notify(ctx, booking, "Trip marked as a no-show", backNote
    ? `Your ride back is cancelled too: ${backNote} Contact Kadao support if you were at the pickup point.`
    : "Contact Kadao support if you were at the pickup point.");
  await dispatchWaiting(ctx, booking.terminalId);
  return null;
}

export const markNoShow = mutation({
  args: noShowArgs,
  returns: v.null(),
  handler: async (ctx, { bookingId, lat, lng }) => {
    const actor = await requirePermission(ctx, "trip:run");
    const { booking } = await ownTrip(ctx, bookingId);
    return await closeNoShow(ctx, booking, actor._id, lat, lng, true);
  },
});

export const markNoShowForDriver = mutation({
  args: noShowArgs,
  returns: v.null(),
  handler: async (ctx, { bookingId, lat, lng }) => {
    const actor = await requirePermission(ctx, "offer:respond_for_driver");
    const { booking } = await requireAssistedTrip(ctx, bookingId);
    // The position is the dispatcher's own: they confirmed with the driver by phone.
    return await closeNoShow(ctx, booking, actor._id, lat, lng, false);
  },
});

/**
 * P1-10: the driver gives back an accepted trip before it starts. It goes to the next driver in
 * rotation (fresh offer rounds, the tourist keeps their paid fee) and counts against the driver:
 * reaching the threshold in the window alerts the admins (TC-P1-10-02/03). The driver can go online
 * again at the end of the rotation.
 */
async function cancelAcceptedTrip(ctx: MutationCtx, booking: Doc<"bookings">, driver: Doc<"drivers">, actorId: Id<"profiles">) {
  if (booking.status !== "accepted") throw new ConvexError({ code: "cannot_cancel_trip", status: booking.status });
  await giveTripBack(ctx, booking, booking.charter && booking.pickupAt !== undefined
    ? "Your driver can no longer take your ride. We are finding you another driver."
    : "Your driver cancelled. We are offering your trip to another driver.");
  // Giving back a booked ride long before pickup (the same free time tourists have) is not held against the driver.
  const { queue } = await configToday(ctx, booking.tenantId);
  if (driverCancelCounts(booking.charter ? booking.pickupAt : undefined, Date.now(), queue.freeCancelHours)) {
    await recordDriverStrike(ctx, booking, driver, "driver_cancelled", actorId);
  }
  await offerNext(ctx, booking._id);
  await dispatchWaiting(ctx, booking.terminalId);
  return null;
}

export const cancelTrip = mutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const { booking, driver } = await ownTrip(ctx, bookingId);
    return await cancelAcceptedTrip(ctx, booking, driver, driver.profileId);
  },
});

/** Assisted mode: the driver told the dispatcher they cannot make the pickup. */
export const cancelTripForDriver = mutation({
  args: { bookingId: v.id("bookings") },
  returns: v.null(),
  handler: async (ctx, { bookingId }) => {
    const actor = await requirePermission(ctx, "offer:respond_for_driver");
    const { booking, driver } = await requireAssistedTrip(ctx, bookingId);
    return await cancelAcceptedTrip(ctx, booking, driver, actor._id);
  },
});

/** End the trip and confirm the cash fare was received. The driver checks in again for the next booking. */
export const endTrip = mutation({
  args: { bookingId: v.id("bookings"), clientEventId: v.string(), cashShown: v.optional(v.number()), secret: v.optional(v.string()), passengerLeft: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { booking, driver } = await ownTrip(ctx, args.bookingId, true);
    return await endAssignedTrip(ctx, booking, driver, args.clientEventId, args.cashShown, { secret: args.secret, passengerLeft: args.passengerLeft });
  },
});

async function completedOnDate(ctx: QueryCtx, driver: Doc<"drivers">, date: string) {
  const start = Date.parse(`${date}T00:00:00+08:00`);
  if (!Number.isFinite(start) || localDate(start) !== date) return [];
  const end = start + DAY_MS;
  const eventsForDriver = (driverId: Id<"drivers"> | undefined) =>
    ctx.db.query("tripEvents").withIndex("by_tenantId_and_driverId_and_type_and_occurredAt", (q) =>
      q.eq("tenantId", driver.tenantId).eq("driverId", driverId).eq("type", "trip_ended").gte("occurredAt", start).lt("occurredAt", end),
    );
  // Earlier completion events were recorded without a driver ID.
  const [events, legacyEvents] = await Promise.all([eventsForDriver(driver._id).take(100), eventsForDriver(undefined).take(1000)]);
  const bookingIds = new Set([...events, ...legacyEvents].map((event) => event.bookingId));
  const bookings: Doc<"bookings">[] = [];
  for (const bookingId of bookingIds) {
    const booking = await ctx.db.get("bookings", bookingId);
    if (booking?.driverId === driver._id && booking.status === "completed") bookings.push(booking);
  }
  return bookings;
}

/**
 * The signed-in driver's account status. Never throws for a driver, so the app can explain a
 * pending application or a suspension instead of failing (driverHome needs an approved driver).
 */
export const driverAccount = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requirePermission(ctx, "offer:respond");
    const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)).unique();
    if (!driver) return null;
    const active = driver.status === "suspended" ? await activeBookingForDriver(ctx, driver._id) : null;
    const finishingTrip = active?.status === "in_progress"
      ? { ...(await bookingSummary(ctx, active)), tripCodeLength: active.tripCode.length }
      : null;
    return { status: driver.status, name: profile.name, plate: driver.plate, finishingTrip };
  },
});

/**
 * The signed-in driver's recent offers (what happened to each) and latest ratings. Ratings show
 * no tourist names: drivers see the feedback, not who gave it.
 */
export const driverActivity = query({
  args: {},
  handler: async (ctx) => {
    const { driver } = await requireDriver(ctx);
    const offers = await ctx.db.query("offers").withIndex("by_driverId", (q) => q.eq("driverId", driver._id)).order("desc").take(8);
    const recentOffers = [];
    for (const o of offers) {
      const b = await ctx.db.get("bookings", o.bookingId);
      if (!b) continue;
      const s = await bookingSummary(ctx, b);
      recentOffers.push({ offerId: o._id, at: o._creationTime, response: o.response, byDispatcher: o.acceptedByDispatcherId !== null, kind: s.kind, pickup: s.pickup, destinationName: s.destinationName, fare: s.fare });
    }
    const reviews = await ctx.db.query("reviews").withIndex("by_driverId", (q) => q.eq("driverId", driver._id)).order("desc").take(5);
    return {
      recentOffers,
      recentReviews: reviews.map((r) => ({ id: r._id, at: r._creationTime, rating: r.rating, comment: r.comment })),
    };
  },
});

/** Everything the driver home screen needs, live. `onDate` = tenant-local today (queries can't read the clock). */
export const driverHome = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const { profile, driver } = await requireDriver(ctx);
    const tenant = await ctx.db.get("tenants", driver.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const area = await areaOf(ctx, driver.tenantId);
    const { config } = await settingsInForce(ctx, tenant, args.onDate);
    const ride = await lineOf(ctx, area, "ride");
    const tour = await lineOf(ctx, area, "tour");
    const skipsUsedToday = ride.skipsDate === args.onDate ? ride.skipsUsed : {};
    const position = (line: Id<"drivers">[]) => {
      const i = line.indexOf(driver._id);
      return i < 0 ? null : i + 1;
    };

    const offerDoc = await openOfferForDriver(ctx, driver._id);
    const offerBooking = offerDoc ? await ctx.db.get("bookings", offerDoc.bookingId) : null;
    const active = await activeBookingForDriver(ctx, driver._id);

    const todays = await completedOnDate(ctx, driver, args.onDate);

    return {
      /** R-07: license and OR/CR expiry, so the app can warn before they lapse. */
      papers: { ...papersStatus(driver.papers, args.onDate), licenseExpiresOn: driver.papers?.licenseExpiresOn ?? null, registrationExpiresOn: driver.papers?.registrationExpiresOn ?? null },
      driver: { name: profile.name, licenseNo: driver.licenseNo ?? null, plate: driver.plate, vehicleDescription: driver.vehicleDescription, rating: driver.rating, tripCount: driver.tripCount },
      /** Online: in the rotation for rides due now (replaces the terminal check-in). */
      checkedIn: ride.line.includes(driver._id),
      dutyStartedAt: active || ride.line.includes(driver._id) ? driver.dutyStartedAt ?? null : null,
      freeSkipsPerDay: config.queue.freeSkipsPerDay,
      position: { ride: position(ride.line), tour: position(tour.line) },
      lineLength: ride.line.length,
      skipsLeft: remainingSkips({ rotation: "ride", line: ride.line, skipsUsed: skipsUsedToday }, driver._id, config.queue.freeSkipsPerDay),
      acceptWindowSeconds: config.queue.acceptWindowSeconds,
      noShowWaitMinutes: config.queue.noShowWaitMinutes,
      offer:
        offerDoc && offerBooking
          ? { offerId: offerDoc._id, createdAt: offerDoc._creationTime, expiresAt: offerDoc.expiresAt, rotation: offerDoc.rotation, /** Booked ahead: passing costs no turn or free skip. */ advance: offerDoc.advance === true, ...(await bookingSummary(ctx, offerBooking)) }
          : null,
      trip: active ? { ...(await bookingSummary(ctx, active)), tripCodeLength: active.tripCode.length, codeCheck: tripCodeCheck(active._id, active.tripCode) } : null,
      /** Booked rides this driver accepted for later (not due yet), soonest first. */
      upcoming: await Promise.all((await upcomingCharters(ctx, driver._id)).slice(0, 20).map(async (b) => ({ ...(await bookingSummary(ctx, b)), codeCheck: tripCodeCheck(b._id, b.tripCode) }))),
      today: {
        trips: todays.length,
        cashFares: todays.reduce((s, b) => s + cashFor(b), 0),
        feeShare: todays.reduce((s, b) => s + driverFeeShareOf(b.quote), 0),
      },
    };
  },
});

// ───────────────────────── dispatcher (assisted mode) ─────────────────────────

async function requireDispatcherDriver(ctx: QueryCtx, driverId: Id<"drivers">, permission: "queue:check_in" | "offer:respond_for_driver") {
  const me = await requirePermission(ctx, permission);
  const driver = await ctx.db.get("drivers", driverId);
  requireInTown(driver, me, "driver_not_found");
  if (driver.status !== "approved") throw new ConvexError({ code: "driver_not_approved" });
  return { me, driver };
}

async function isAssistedTrip(ctx: QueryCtx, booking: Doc<"bookings">, driver: Doc<"drivers">) {
  if (driver.hasSmartphone) return false;
  const acceptedOffer = await ctx.db.query("offers")
    .withIndex("by_bookingId_and_response", (q) => q.eq("bookingId", booking._id).eq("response", "accepted"))
    .order("desc")
    .first();
  return acceptedOffer?.tenantId === driver.tenantId && acceptedOffer.driverId === driver._id && acceptedOffer.acceptedByDispatcherId !== null;
}

async function requireAssistedTrip(ctx: QueryCtx, bookingId: Id<"bookings">) {
  const me = await requirePermission(ctx, "offer:respond_for_driver");
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking?.driverId || booking.tenantId !== me.tenantId) throw new ConvexError({ code: "booking_not_found" });
  const driver = await ctx.db.get("drivers", booking.driverId);
  // A suspended driver's trip under way is finished by the dispatcher (the driver app is locked).
  const suspendedMidTrip = driver?.status === "suspended" && booking.status === "in_progress";
  if (!driver || driver.tenantId !== me.tenantId || !(suspendedMidTrip || (await isAssistedTrip(ctx, booking, driver)))) {
    throw new ConvexError({ code: "not_an_assisted_trip" });
  }
  return { booking, driver };
}

export const startTripForDriver = mutation({
  args: { bookingId: v.id("bookings"), tripCode: v.string(), clientEventId: v.string() },
  returns: startResult,
  handler: async (ctx, args) => {
    const { booking } = await requireAssistedTrip(ctx, args.bookingId);
    return await startAssignedTrip(ctx, booking, args.tripCode, args.clientEventId, "assisted");
  },
});

export const endTripForDriver = mutation({
  args: { bookingId: v.id("bookings"), cashReceived: v.boolean(), clientEventId: v.string(), cashShown: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { booking, driver } = await requireAssistedTrip(ctx, args.bookingId);
    if (!args.cashReceived) throw new ConvexError({ code: "cash_confirmation_required" });
    return await endAssignedTrip(ctx, booking, driver, args.clientEventId, args.cashShown, "assisted");
  },
});

/** Live board: online drivers in turn, trips under way and bookings waiting for a driver. */
export const board = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "queue:view");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const area = await areaOf(ctx, me.tenantId);
    const { config } = await settingsInForce(ctx, tenant, args.onDate);

    const lineView = async (rotation: "ride" | "tour") => {
      const q = await lineOf(ctx, area, rotation);
      const skipsUsed = q.skipsDate === args.onDate ? q.skipsUsed : {};
      return await Promise.all(
        q.line.map(async (driverId, i) => {
          const offer = await openOfferForDriver(ctx, driverId);
          const b = offer ? await ctx.db.get("bookings", offer.bookingId) : null;
          return {
            position: i + 1,
            ...(await driverCard(ctx, driverId)),
            skipsLeft: Math.max(0, config.queue.freeSkipsPerDay - (skipsUsed[driverId] ?? 0)),
            offer: offer && b ? { offerId: offer._id, createdAt: offer._creationTime, expiresAt: offer.expiresAt, ...(await bookingSummary(ctx, b)) } : null,
          };
        }),
      );
    };

    const drivers = await ctx.db
      .query("drivers")
      .withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved"))
      .take(200);
    // Suspended drivers still on a trip stay visible so the dispatcher can finish it.
    const suspended = await ctx.db
      .query("drivers")
      .withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "suspended"))
      .take(200);
    const rideLine = await lineView("ride");
    const inLine = new Set(rideLine.map((d) => d.driverId));
    const onTrip = [];
    const offDuty = [];
    for (const d of drivers) {
      if (inLine.has(d._id)) continue;
      const b = await activeBookingForDriver(ctx, d._id);
      if (b) {
        onTrip.push({
          ...(await driverCard(ctx, d._id)),
          trip: await bookingSummary(ctx, b),
          assisted: can(me.activeRole, "offer:respond_for_driver") && await isAssistedTrip(ctx, b, d),
          suspended: false,
        });
      }
      else offDuty.push(await driverCard(ctx, d._id));
    }
    for (const d of suspended) {
      const b = await activeBookingForDriver(ctx, d._id);
      if (b?.status === "in_progress") {
        onTrip.push({ ...(await driverCard(ctx, d._id)), trip: await bookingSummary(ctx, b), assisted: can(me.activeRole, "offer:respond_for_driver"), suspended: true });
      }
    }
    const waiting = (
      await ctx.db
        .query("bookings")
        .withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "offering"))
        .take(50)
    ).filter((b) => b.terminalId === area?._id);

    return {
      acceptWindowSeconds: config.queue.acceptWindowSeconds,
      freeSkipsPerDay: config.queue.freeSkipsPerDay,
      rideLine,
      tourLine: await lineView("tour"),
      onTrip,
      offDuty,
      openBookings: await Promise.all(waiting.map(async (b) => ({
        ...await bookingSummary(ctx, b),
        pickupAt: b.pickupAt ?? null,
        dispatchScheduled: b.dispatchScheduled ?? false,
      }))),
    };
  },
});

export const dispatcherCheckIn = mutation({
  args: { driverId: v.id("drivers") },
  handler: async (ctx, args) => {
    const { driver } = await requireDispatcherDriver(ctx, args.driverId, "queue:check_in");
    await checkInDriver(ctx, driver, localDate(Date.now()));
    return null;
  },
});

export const dispatcherCheckOut = mutation({
  args: { driverId: v.id("drivers") },
  handler: async (ctx, args) => {
    const { driver } = await requireDispatcherDriver(ctx, args.driverId, "queue:check_in");
    await checkOutDriver(ctx, driver, localDate(Date.now()));
    return null;
  },
});

/** Assisted mode: a dispatcher accepts for a driver after confirming by call or SMS. */
export const acceptForDriver = mutation({
  args: { offerId: v.id("offers") },
  handler: async (ctx, args) => {
    const offer = await ctx.db.get("offers", args.offerId);
    if (!offer) throw new ConvexError({ code: "offer_not_found" });
    const { me } = await requireDispatcherDriver(ctx, offer.driverId, "offer:respond_for_driver");
    await acceptOffer(ctx, offer, me._id);
    return null;
  },
});

/** Assisted mode: the driver said no on the phone. */
export const declineForDriver = mutation({
  args: { offerId: v.id("offers") },
  handler: async (ctx, args) => {
    const offer = await ctx.db.get("offers", args.offerId);
    if (!offer) throw new ConvexError({ code: "offer_not_found" });
    await requireDispatcherDriver(ctx, offer.driverId, "offer:respond_for_driver");
    requireOpenOfferWindow(offer);
    await passOffer(ctx, offer, "declined");
    return null;
  },
});

// ───────────────────────── onboarding ─────────────────────────

/**
 * A driver account without a driver record (for example one that accepted a beta invitation) adds
 * its license and vehicle details and accepts the private-charter terms. The record starts as
 * pending: the admin checks the papers and approves it on the Drivers page.
 */
export const registerDriver = mutation({
  args: { ...driverDetailsArgs, acceptTerms: v.literal(true) },
  returns: v.id("drivers"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "offer:respond");
    if (me.activeRole !== "driver") throw new ConvexError({ code: "forbidden" });
    if (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique()) throw new ConvexError({ code: "driver_already_registered" });
    const details = cleanDriverDetails(args);
    const driverId = await ctx.db.insert("drivers", {
      tenantId: me.tenantId, profileId: me._id, ...details, termsAcceptedAt: Date.now(),
      status: "pending", hasSmartphone: args.hasSmartphone, yearsActive: 0, rating: 0, ratingCount: 0, tripCount: 0,
    });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "driver.registered", entity: "drivers", entityId: driverId, detail: `${details.licenseNo} ${details.plate}` });
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "Driver to verify", `${me.name} (${details.plate}, license ${details.licenseNo}) added their driver details. Check the license and OR/CR, then approve them on the Drivers page.`);
    return driverId;
  },
});
