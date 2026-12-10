/**
 * Server-authoritative rotation dispatch (docs/architecture/dispatch-engine.md).
 * Queue order and skip rules come from packages/core/queue; this file adds persistence,
 * eligibility, offer timers and fairness invariants:
 *   - one open offer per booking, one open offer per driver
 *   - offers expire exactly after the accept window (scheduler), never decided by a phone
 *   - nobody is offered the same booking twice in a round; after queue.maxOfferRounds the
 *     booking is cancelled and the fee becomes credit
 */
import { busyClash, CHARTER_DUE_MS, charterAcceptWindowMs, charterBusy, charterOrder, checkIn, requestedFirst, decline, driverCancelsNeedReview, leave, papersAllowOffers, resetSkips, type QueueState, type Rotation } from "@kadao/core";
import { ConvexError } from "convex/values";

import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { audit } from "./audit";
import { addRefunds, cancelReturnLeg, notify, refundRide, refundSentence } from "./booking";
import { configToday, settingsInForce } from "./tenant";
import { DAY_MS, localDate } from "./time";
import { notifyActiveRoles } from "./notify";
import { addNotification } from "./notifications";
import { pickupCancelled } from "./resortPickup";

/**
 * Offer rounds and the dispatch window are tenant settings (queue.maxOfferRounds, dispatchWaitMinutes).
 * A booked charter keeps looking for a driver until half an hour before pickup, however far ahead.
 */
export async function scheduleDispatchDeadline(ctx: MutationCtx, bookingId: Id<"bookings">) {
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking) return;
  const { queue } = await configToday(ctx, booking.tenantId);
  const now = Date.now();
  const window = now + queue.dispatchWaitMinutes * 60_000;
  // A booked charter still without a driver when due is offered to online drivers until half an hour before pickup.
  const deadline = isBookedCharter(booking) ? Math.max(window, booking.pickupAt - CHARTER_DUE_MS / 2) : window;
  await ctx.db.patch("bookings", bookingId, { dispatchDeadline: deadline });
  await ctx.scheduler.runAt(deadline, internal.bookings.expireUnassigned, { bookingId });
}
const ROTATIONS: Rotation[] = ["ride", "tour"];

/**
 * A charter booked for a time (not a resort pick-up for now): it is offered to every fitting driver as
 * soon as it is paid, even days ahead, so the driver can plan their day (decided 2026-12-08).
 */
type BookedCharter = Doc<"bookings"> & { charter: NonNullable<Doc<"bookings">["charter"]>; pickupAt: number };
export const isBookedCharter = (b: Doc<"bookings">): b is BookedCharter =>
  b.charter !== undefined && b.pickupAt !== undefined;

/** When a scheduled booking may be offered to drivers: a booked charter at once, other rides at pickup. */
export const offerFrom = (booking: Doc<"bookings">) =>
  booking.pickupAt === undefined || isBookedCharter(booking) ? 0 : booking.pickupAt;

/** A booked charter accepted for later is "upcoming"; from an hour before pickup it is due. */
const isDue = (b: Doc<"bookings">, now: number) => !isBookedCharter(b) || b.pickupAt - now <= CHARTER_DUE_MS;

/** When a booking keeps its driver busy. A ride or tour starting now: until its expected end. */
async function busyWindow(ctx: QueryCtx, b: Doc<"bookings">, now: number) {
  if (b.charter) return charterBusy({ pickupAt: b.pickupAt ?? now, tripType: b.charter.tripType, km: b.charter.km, hours: b.charter.hours, returnAt: b.charter.returnAt });
  const tour = b.tourId ? await ctx.db.get("tours", b.tourId) : null;
  const start = b.pickupAt ?? now;
  return { start, end: start + (tour ? tour.durationHours * 60 : 90) * 60_000 };
}

/** The driver's accepted booked charters that are not due yet, soonest first. */
export async function upcomingCharters(ctx: QueryCtx, driverId: Id<"drivers">, now = Date.now()) {
  const accepted = await ctx.db.query("bookings").withIndex("by_driverId_and_status", (q) => q.eq("driverId", driverId).eq("status", "accepted")).take(50);
  return accepted.filter((b) => !isDue(b, now)).sort((a, z) => (a.pickupAt ?? 0) - (z.pickupAt ?? 0));
}

/** The booking fits around the driver's booked charters (with a gap to get from one to the next). */
async function fitsSchedule(ctx: QueryCtx, driverId: Id<"drivers">, booking: Doc<"bookings">, now: number) {
  const upcoming = (await upcomingCharters(ctx, driverId, now)).filter((b) => b._id !== booking._id);
  if (upcoming.length === 0) return true;
  const mine = await busyWindow(ctx, booking, now);
  for (const b of upcoming) if (busyClash(mine, await busyWindow(ctx, b, now))) return false;
  return true;
}

export const rotationFor = (booking: Doc<"bookings">): Rotation => (booking.kind === "tour" ? "tour" : "ride");

export async function queueDoc(ctx: QueryCtx, terminalId: Id<"terminals">, rotation: Rotation) {
  const q = await ctx.db
    .query("queues")
    .withIndex("by_terminalId_and_rotation", (x) => x.eq("terminalId", terminalId).eq("rotation", rotation))
    .unique();
  if (!q) throw new ConvexError({ code: "queue_missing", rotation });
  return q;
}

const toState = (q: Doc<"queues">, today: string): QueueState => {
  const state: QueueState = { rotation: q.rotation, line: q.line, skipsUsed: q.skipsUsed };
  return q.skipsDate === today ? state : resetSkips(state); // free skips reset daily (tenant-local)
};

/** Read-modify-write one queue inside the current transaction. */
async function updateQueue(ctx: MutationCtx, terminalId: Id<"terminals">, rotation: Rotation, today: string, fn: (s: QueueState) => QueueState) {
  const q = await queueDoc(ctx, terminalId, rotation);
  const next = fn(toState(q, today));
  await ctx.db.patch("queues", q._id, { line: next.line as Id<"drivers">[], skipsUsed: next.skipsUsed, skipsDate: today });
  return next;
}

export async function joinLines(ctx: MutationCtx, terminalId: Id<"terminals">, driverId: Id<"drivers">, today: string) {
  for (const r of ROTATIONS) await updateQueue(ctx, terminalId, r, today, (s) => checkIn(s, driverId));
}

export async function leaveLines(ctx: MutationCtx, terminalId: Id<"terminals">, driverId: Id<"drivers">, today: string) {
  for (const r of ROTATIONS) await updateQueue(ctx, terminalId, r, today, (s) => leave(s, driverId));
}

export async function openOfferForDriver(ctx: QueryCtx, driverId: Id<"drivers">) {
  return await ctx.db
    .query("offers")
    .withIndex("by_driverId_and_response", (q) => q.eq("driverId", driverId).eq("response", null))
    .first();
}

/**
 * A driver currently serving a booking (on trip, or accepted and due) is busy. A booked charter
 * accepted for later does not keep them from other trips until an hour before its pickup.
 */
export async function activeBookingForDriver(ctx: QueryCtx, driverId: Id<"drivers">) {
  const inProgress = await ctx.db.query("bookings").withIndex("by_driverId_and_status", (q) => q.eq("driverId", driverId).eq("status", "in_progress")).first();
  if (inProgress) return inProgress;
  const now = Date.now();
  const accepted = await ctx.db.query("bookings").withIndex("by_driverId_and_status", (q) => q.eq("driverId", driverId).eq("status", "accepted")).take(50);
  return accepted.filter((b) => isDue(b, now)).sort((a, z) => (a.pickupAt ?? 0) - (z.pickupAt ?? 0))[0] ?? null;
}

/** Driver records call a motorcycle a "motorbike"; charters use the rate card's names. */
export const DRIVER_VEHICLE = { tricycle: "tricycle", motorcycle: "motorbike", car: "car" } as const;

/** A charter goes only to a driver with the vehicle the tourist booked. */
export function driverFitsBooking(driver: Doc<"drivers">, booking: Doc<"bookings">) {
  return !booking.charter || driver.vehicle === DRIVER_VEHICLE[booking.charter.vehicle];
}

async function canReceiveOffers(ctx: QueryCtx, driverId: Id<"drivers">, booking: Doc<"bookings">) {
  const d = await ctx.db.get("drivers", driverId);
  if (!d || d.tenantId !== booking.tenantId || d.status !== "approved" || !driverFitsBooking(d, booking)) return false;
  // R-07: the license and OR/CR must be valid on the day of the ride, not only today (booked days ahead).
  if (!papersAllowOffers(d.papers, localDate(Math.max(Date.now(), booking.charter?.returnAt ?? booking.pickupAt ?? 0)))) return false;
  if (booking.notDriverIds?.includes(driverId)) return false;
  const p = await ctx.db.get("profiles", d.profileId);
  if (!p || p.tenantId !== booking.tenantId || p.suspended || p.activeRole !== "driver") return false;
  const report = await ctx.db.query("reports").withIndex("by_reporterId_and_driverId_and_serious", (q) =>
    q.eq("reporterId", booking.touristId).eq("driverId", driverId).eq("serious", true)).first();
  return report === null && await fitsSchedule(ctx, driverId, booking, Date.now());
}

/**
 * Offer `bookingId` to the next eligible driver in its rotation, or wait / give up.
 * Safe to call any time: it does nothing unless the booking is offering with no open offer.
 */
export async function offerNext(
  ctx: MutationCtx,
  bookingId: Id<"bookings">,
): Promise<void> {
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking || booking.status !== "offering") return;
  const now = Date.now();
  // Booked ahead: every fitting driver. Once due (an hour before pickup), like any ride: online drivers in turn.
  if (isBookedCharter(booking) && !isDue(booking, now)) return await offerBookedCharter(ctx, booking, now);
  if (booking.pickupAt !== undefined && offerFrom(booking) > now) return;
  const open = await ctx.db
    .query("offers")
    .withIndex("by_bookingId_and_response", (q) => q.eq("bookingId", bookingId).eq("response", null))
    .first();
  if (open) return;
  const offers = await ctx.db
    .query("offers")
    .withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId))
    .take(500);
  const today = localDate(now);
  const tenant = await ctx.db.get("tenants", booking.tenantId);
  if (!tenant) return;
  const { config } = await settingsInForce(ctx, tenant, today);
  const rotation = rotationFor(booking);
  const { line } = await queueDoc(ctx, booking.terminalId, rotation);
  const eligibility = new Map<Id<"drivers">, boolean>();
  // Rounds restart for a trip given back to the rotation; earlier passes do not count against it.
  const base = booking.reofferAfterRound ?? 0;
  const live = offers.filter((o) => o.round > base);
  let round = live.reduce((m, o) => Math.max(m, o.round), base + 1);
  for (; round <= base + config.queue.maxOfferRounds; round++) {
    const offeredThisRound = new Set<string>(live.filter((o) => o.round === round).map((o) => o.driverId));
    let waitingForDriver = false;
    let eligibleInLine = 0;
    for (const driverId of line) {
      let eligible = eligibility.get(driverId);
      if (eligible === undefined) {
        eligible = await canReceiveOffers(ctx, driverId, booking);
        eligibility.set(driverId, eligible);
      }
      if (!eligible) continue;
      eligibleInLine++;
      if (offeredThisRound.has(driverId)) continue;
      if (await openOfferForDriver(ctx, driverId) || await activeBookingForDriver(ctx, driverId)) {
        waitingForDriver = true;
        continue;
      }
      const offerId = await ctx.db.insert("offers", {
        tenantId: booking.tenantId,
        bookingId,
        driverId,
        rotation,
        round,
        expiresAt: now + config.queue.acceptWindowSeconds * 1000,
        response: null,
        acceptedByDispatcherId: null,
      });
      await ctx.scheduler.runAfter(config.queue.acceptWindowSeconds * 1000, internal.dispatch.expireOffer, { offerId });
      return;
    }
    // Someone in line hasn't been offered yet but is busy right now: wait for them to free up.
    // Nobody eligible in line at all (empty or only suspended drivers): wait for a driver to go online
    // rather than burning rounds, so a momentarily empty line never cancels a paid booking.
    if (waitingForDriver || eligibleInLine === 0) return;
    // Everyone in line has passed this round: start the next round.
  }

  await giveUp(ctx, booking);
}

/** Nobody takes the booking: cancel it and give the money back. */
async function giveUp(ctx: MutationCtx, booking: Doc<"bookings">) {
  await ctx.db.patch("bookings", booking._id, { status: "cancelled" });
  if (isBookedCharter(booking)) {
    await notifyActiveRoles(ctx, booking.tenantId, ["admin", "super_admin"], "Booked ride without a driver", `No driver accepted ride ${booking.tripCode} for ${manilaWhen(booking.pickupAt)}. It was cancelled and refunded.`);
  }
  await pickupCancelled(ctx, booking);
  const out = await refundRide(ctx, booking);
  // No way there means no way back: the return ride is cancelled and refunded too.
  const back = await cancelReturnLeg(ctx, booking);
  await notify(
    ctx,
    booking,
    "No driver available",
    `Sorry, no driver could take your ride.${back.toMethod + back.toCredit > 0 ? " Your ride back is cancelled too." : ""} ${refundSentence(addRefunds(out, back))}`.trim(),
  );
}

/** "Sat, Dec 12, 9:00 AM" in Manila time. */
export const manilaWhen = (at: number) =>
  new Date(at).toLocaleString("en-PH", { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** After every fitting driver passed, a booked charter is offered again this long later (until it is due). */
const CHARTER_RETRY_MS = 2 * 60 * 60_000;

/**
 * Offer a booked charter to the next fitting driver: every approved driver with the booked vehicle
 * whose other booked rides leave room for it, whether or not they are online. Fewer upcoming
 * rides first, then whoever got a charter longest ago (core charterOrder). One open offer at a time; a
 * pass costs no place in the online rotation. When everyone passed, it is offered again later; it is
 * cancelled and refunded only if still without a driver when due (scheduleDispatchDeadline).
 */
async function offerBookedCharter(ctx: MutationCtx, booking: BookedCharter, now: number) {
  const open = await ctx.db.query("offers").withIndex("by_bookingId_and_response", (q) => q.eq("bookingId", booking._id).eq("response", null)).first();
  if (open) return;
  const tenant = await ctx.db.get("tenants", booking.tenantId);
  if (!tenant) return;
  const { config } = await settingsInForce(ctx, tenant, localDate(now));
  const offers = await ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).take(500);
  const base = booking.reofferAfterRound ?? 0;
  const live = offers.filter((o) => o.round > base);
  const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", booking.tenantId).eq("status", "approved")).take(300);
  const candidates = [];
  for (const d of drivers) {
    if (!(await canReceiveOffers(ctx, d._id, booking))) continue;
    candidates.push({ driver: d, upcoming: (await upcomingCharters(ctx, d._id, now)).length, lastCharterAt: d.lastCharterAt ?? null, joinedAt: d._creationTime });
  }
  // A driver the tourist asked for goes first; fair order follows (decided 2026-12-08).
  const order = requestedFirst(charterOrder(candidates), booking.requestedDriverId);
  let round = live.reduce((m, o) => Math.max(m, o.round), base + 1);
  for (; round <= base + config.queue.maxOfferRounds; round++) {
    const asked = new Set<string>(live.filter((o) => o.round === round).map((o) => o.driverId));
    let holdingAnOffer = false;
    for (const { driver } of order) {
      if (asked.has(driver._id)) continue;
      if (await openOfferForDriver(ctx, driver._id)) {
        holdingAnOffer = true;
        continue;
      }
      const window = charterAcceptWindowMs(booking.pickupAt, now, config.queue);
      const offerId = await ctx.db.insert("offers", {
        tenantId: booking.tenantId, bookingId: booking._id, driverId: driver._id, rotation: "ride", round,
        expiresAt: now + window, response: null, acceptedByDispatcherId: null, advance: true,
      });
      await ctx.scheduler.runAfter(window, internal.dispatch.expireOffer, { offerId });
      const askedForYou = driver._id === booking.requestedDriverId ? " A passenger you drove before asked for you." : "";
      await notifyDriver(ctx, driver, "Booked ride for you", `A ${booking.charter.tripType.replace("_", "-")} ride on ${manilaWhen(booking.pickupAt)}. Answer within ${Math.round(window / 60_000) || 1} min.${askedForYou}`, booking._id);
      return;
    }
    // A fitting driver is answering another offer: ask again when that offer has run out.
    if (holdingAnOffer) {
      await ctx.scheduler.runAfter(charterAcceptWindowMs(booking.pickupAt, now, config.queue) + 1000, internal.bookings.retryBookedCharter, { bookingId: booking._id });
      return;
    }
    // Nobody fits right now (or nobody is approved): look again later.
    if (order.length === 0) break;
  }
  // Everyone passed (or nobody fits): ask again later with fresh rounds, while there is time. When the
  // ride is due it goes to online drivers in turn (offerNext), and is refunded if nobody takes it there.
  const retryAt = Math.min(now + CHARTER_RETRY_MS, booking.pickupAt - CHARTER_DUE_MS);
  if (order.length > 0) await ctx.db.patch("bookings", booking._id, { reofferAfterRound: Math.max(round - 1, base) });
  await ctx.scheduler.runAt(retryAt, internal.bookings.retryBookedCharter, { bookingId: booking._id });
  if (order.length > 0 && base === 0) {
    await notifyActiveRoles(ctx, booking.tenantId, ["admin", "super_admin"], "Booked ride still without a driver",
      `Every fitting driver passed on ride ${booking.tripCode} for ${manilaWhen(booking.pickupAt)}. It is offered again every 2 hours until an hour before pickup.`);
  }
}

/** Offer every waiting booking at a terminal (after a driver frees up or checks in). */
export async function dispatchWaiting(ctx: MutationCtx, terminalId: Id<"terminals">) {
  const now = Date.now();
  // Booked charters are offered whatever their pickup time; other scheduled rides from their pickup.
  const waiting = (await ctx.db
    .query("bookings")
    .withIndex("by_terminalId_and_status_and_pickupAt", (q) => q.eq("terminalId", terminalId).eq("status", "offering"))
    .take(100)).filter((b) => offerFrom(b) <= now && isDue(b, now));
  // Booked charters not due yet are not tied to the line: their own offers and retries move them.
  // Scheduled rides are started by their own job (bookings.dispatchScheduledRide), which sends
  // the "Finding your driver" notice exactly once; skip them here until that job has run.
  for (const b of waiting.filter((x) => !x.dispatchScheduled).sort((a, z) => a._creationTime - z._creationTime)) {
    await offerNext(ctx, b._id);
  }
}

/** Decline or timeout: apply free-skip rules, then move the booking on. */
export async function passOffer(ctx: MutationCtx, offer: Doc<"offers">, response: "declined" | "expired") {
  const booking = await ctx.db.get("bookings", offer.bookingId);
  await ctx.db.patch("offers", offer._id, { response });
  if (response === "declined") await answered(ctx, offer.driverId);
  if (!booking) return;
  const today = localDate(Date.now());
  const tenant = await ctx.db.get("tenants", booking.tenantId);
  if (!tenant) return;
  const { config } = await settingsInForce(ctx, tenant, today);
  // Passing a booked ride offered outside the line costs no place in the line.
  if (!offer.advance) await updateQueue(ctx, booking.terminalId, offer.rotation, today, (s) => decline(s, offer.driverId, config.queue.freeSkipsPerDay));
  await offerNext(ctx, booking._id);
  await dispatchWaiting(ctx, booking.terminalId);
}

/** Accept (by the driver or a dispatcher for them). Late accepts are rejected. */
export function requireOpenOfferWindow(offer: Doc<"offers">) {
  if (offer.response !== null || Date.now() >= offer.expiresAt) throw new ConvexError({ code: "offer_expired" });
}

export async function acceptOffer(ctx: MutationCtx, offer: Doc<"offers">, dispatcherId: Id<"profiles"> | null) {
  requireOpenOfferWindow(offer);
  const booking = await ctx.db.get("bookings", offer.bookingId);
  if (!booking || booking.status !== "offering") throw new ConvexError({ code: "offer_expired" });
  if (!(await canReceiveOffers(ctx, offer.driverId, booking))) throw new ConvexError({ code: "driver_not_approved" });
  await ctx.db.patch("offers", offer._id, { response: "accepted", acceptedByDispatcherId: dispatcherId });
  await answered(ctx, offer.driverId);
  const now = Date.now();
  await ctx.db.patch("bookings", booking._id, { status: "accepted", driverId: offer.driverId, assignedAt: now });
  const driver = await ctx.db.get("drivers", offer.driverId);
  const profile = driver ? await ctx.db.get("profiles", driver.profileId) : null;
  const who = `${profile?.name ?? "Your driver"} (${driver?.vehicleDescription ?? "tricycle"}, ${driver?.plate ?? ""})`;
  if (isBookedCharter(booking)) await ctx.db.patch("drivers", offer.driverId, { lastCharterAt: now });
  if (isBookedCharter(booking) && !isDue(booking, now)) {
    // Booked ahead: the driver keeps working until the ride is due, then is reminded (bookings.bookedCharterDue).
    await ctx.scheduler.runAt(booking.pickupAt - CHARTER_DUE_MS, internal.bookings.bookedCharterDue, { bookingId: booking._id, driverId: offer.driverId });
    await notify(ctx, booking, "Driver confirmed", `${who} will pick you up on ${manilaWhen(booking.pickupAt)}. Show trip code ${booking.tripCode} when they arrive.`);
  } else {
    await leaveLines(ctx, booking.terminalId, offer.driverId, localDate(now));
    await notify(ctx, booking, "Driver assigned!", `${who} is on the way. Show trip code ${booking.tripCode}.`);
  }
  await dispatchWaiting(ctx, booking.terminalId);
}

/** The driver answered an offer (or checked in): their run of unanswered offers starts again. */
export async function answered(ctx: MutationCtx, driverId: Id<"drivers">) {
  const driver = await ctx.db.get("drivers", driverId);
  if (driver?.missedOffers) await ctx.db.patch("drivers", driverId, { missedOffers: 0 });
}

/**
 * P1-10: a trip the driver let down (gave back, or never arrived for) is recorded against them.
 * Reaching the threshold within the window alerts the admins, who decide on a suspension.
 */
export async function recordDriverStrike(ctx: MutationCtx, booking: Doc<"bookings">, driver: Doc<"drivers">, type: "driver_cancelled" | "driver_late", actorId: Id<"profiles">) {
  const now = Date.now();
  await ctx.db.insert("tripEvents", {
    tenantId: booking.tenantId, bookingId: booking._id, driverId: driver._id, clientEventId: `${type}:${booking._id}:${now}`,
    type, occurredAt: now, minutes: null,
  });
  await audit(ctx, { tenantId: booking.tenantId, actorId, action: `trip.${type}`, entity: "bookings", entityId: booking._id });
  const { queue } = await configToday(ctx, booking.tenantId);
  const since = now - queue.driverAlertDays * DAY_MS;
  let strikes = 0;
  for (const t of ["driver_cancelled", "driver_late"] as const) {
    strikes += (await ctx.db.query("tripEvents").withIndex("by_tenantId_and_driverId_and_type_and_occurredAt", (q) =>
      q.eq("tenantId", booking.tenantId).eq("driverId", driver._id).eq("type", t).gte("occurredAt", since)).take(50)).length;
  }
  if (!driverCancelsNeedReview(strikes, queue.driverAlertStrikes)) return;
  const profile = await ctx.db.get("profiles", driver.profileId);
  const body = `${profile?.name ?? "A driver"} (${driver.plate}) cancelled or missed ${strikes} accepted trips in the last ${queue.driverAlertDays} days. Review them in Drivers.`;
  await notifyActiveRoles(ctx, booking.tenantId, ["admin", "super_admin"], "Driver cancels to review", body);
}

/** Tell a driver something about their own trip or place in line. */
export async function notifyDriver(ctx: MutationCtx, driver: Doc<"drivers">, title: string, body: string, bookingId: Id<"bookings"> | null = null) {
  await addNotification(ctx, { tenantId: driver.tenantId, profileId: driver.profileId, type: "booking", title, body, bookingId, read: false });
}

/**
 * An accepted trip that has not started goes back to the rotation (its driver was suspended or
 * cancelled). The tourist did nothing wrong: the trip gets fresh offer rounds, so drivers who passed
 * earlier are asked again instead of the trip being cancelled at once, and a new dispatch window.
 * The caller offers it (offerNext) once the driver has left the lines.
 */
export async function giveTripBack(ctx: MutationCtx, b: Doc<"bookings">, body: string) {
  const past = await ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", b._id)).take(500);
  const reofferAfterRound = past.reduce((m, o) => Math.max(m, o.round), b.reofferAfterRound ?? 0);
  await ctx.db.patch("bookings", b._id, { status: "offering", driverId: null, assignedAt: undefined, arrivedAt: undefined, arrivalVerified: undefined, reofferAfterRound });
  // The old driver's reminder for a booked ride finds the booking no longer theirs and does nothing.
  const location = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", b._id)).unique();
  if (location) await ctx.db.delete("liveTripLocations", location._id);
  await scheduleDispatchDeadline(ctx, b._id);
  await notify(ctx, b, "Finding you another driver", body);
}

/**
 * Take a driver off duty right away (suspension): an open offer goes to the next driver without
 * using a skip, and the driver leaves both lines. An accepted trip that has not started goes back
 * to the rotation for another driver. A trip already under way is not interrupted: the dispatcher
 * can finish it on the board (see dispatch.board / requireAssistedTrip). With `keepBooked` (the driver
 * only switches dashboards) the rides they accepted for later stay theirs.
 */
export async function takeDriverOffDuty(ctx: MutationCtx, driver: Doc<"drivers">, { keepBooked = false } = {}) {
  const open = await openOfferForDriver(ctx, driver._id);
  if (open) await ctx.db.patch("offers", open._id, { response: "expired" });
  const notStarted = keepBooked ? [] : await ctx.db
    .query("bookings")
    .withIndex("by_driverId_and_status", (q) => q.eq("driverId", driver._id).eq("status", "accepted"))
    .take(100);
  for (const b of notStarted) {
    await giveTripBack(ctx, b, "Your driver can no longer take this trip. We are offering it to another driver.");
  }
  const today = localDate(Date.now());
  for await (const terminal of ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", driver.tenantId))) {
    await leaveLines(ctx, terminal._id, driver._id, today);
    if (open) await offerNext(ctx, open.bookingId);
    for (const b of notStarted) if (b.terminalId === terminal._id) await offerNext(ctx, b._id);
    await dispatchWaiting(ctx, terminal._id);
  }
}
