/**
 * Server-authoritative rotation dispatch (docs/architecture/dispatch-engine.md).
 * Queue order and skip rules come from packages/core/queue; this file adds persistence,
 * eligibility, offer timers and fairness invariants:
 *   - one open offer per booking, one open offer per driver
 *   - offers expire exactly after the accept window (scheduler), never decided by a phone
 *   - nobody is offered the same booking twice in a round; after queue.maxOfferRounds the
 *     booking is cancelled and the fee becomes credit
 */
import { checkIn, decline, driverCancelsNeedReview, leave, resetSkips, type QueueState, type Rotation } from "@kadao/core";
import { ConvexError } from "convex/values";

import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { audit } from "./audit";
import { addRefunds, cancelReturnLeg, notify, refundRide, refundSentence } from "./booking";
import { configToday, settingsInForce } from "./tenant";
import { DAY_MS, localDate } from "./time";
import { notifyActiveRoles } from "./notify";

/** Offer rounds and the dispatch window are tenant settings (queue.maxOfferRounds, dispatchWaitMinutes). */
export async function scheduleDispatchDeadline(ctx: MutationCtx, bookingId: Id<"bookings">) {
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking) return;
  const { queue } = await configToday(ctx, booking.tenantId);
  const deadline = Date.now() + queue.dispatchWaitMinutes * 60_000;
  await ctx.db.patch("bookings", bookingId, { dispatchDeadline: deadline });
  await ctx.scheduler.runAt(deadline, internal.bookings.expireUnassigned, { bookingId });
}
const ROTATIONS: Rotation[] = ["ride", "tour"];

/** Charters are offered to drivers this long before pickup, so the tourist knows their driver ahead. */
export const CHARTER_OFFER_AHEAD_MS = 60 * 60_000;

/** When a scheduled booking may be offered to drivers: a charter an hour ahead, other rides at pickup. */
export const offerFrom = (booking: Doc<"bookings">) =>
  booking.pickupAt === undefined ? 0 : booking.charter ? booking.pickupAt - CHARTER_OFFER_AHEAD_MS : booking.pickupAt;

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

/** A driver currently serving a booking (accepted or on trip) is busy. */
export async function activeBookingForDriver(ctx: QueryCtx, driverId: Id<"drivers">) {
  const [accepted, inProgress] = await Promise.all(
    (["accepted", "in_progress"] as const).map((status) =>
      ctx.db.query("bookings").withIndex("by_driverId_and_status", (q) => q.eq("driverId", driverId).eq("status", status)).first(),
    ),
  );
  return inProgress ?? accepted;
}

/** Driver records call a motorcycle a "motorbike"; charters use the rate card's names. */
const DRIVER_VEHICLE = { tricycle: "tricycle", motorcycle: "motorbike", car: "car" } as const;

/** A charter goes only to a driver with the vehicle the tourist booked. */
export function driverFitsBooking(driver: Doc<"drivers">, booking: Doc<"bookings">) {
  return !booking.charter || driver.vehicle === DRIVER_VEHICLE[booking.charter.vehicle];
}

async function canReceiveOffers(ctx: QueryCtx, driverId: Id<"drivers">, booking: Doc<"bookings">) {
  const d = await ctx.db.get("drivers", driverId);
  if (!d || d.tenantId !== booking.tenantId || d.status !== "approved" || !driverFitsBooking(d, booking)) return false;
  const p = await ctx.db.get("profiles", d.profileId);
  if (!p || p.tenantId !== booking.tenantId || p.suspended || p.activeRole !== "driver") return false;
  const report = await ctx.db.query("reports").withIndex("by_reporterId_and_driverId_and_serious", (q) =>
    q.eq("reporterId", booking.touristId).eq("driverId", driverId).eq("serious", true)).first();
  return report === null;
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
    // Nobody eligible in line at all (empty or only suspended drivers): wait for a check-in
    // rather than burning rounds, so a momentarily empty line never cancels a paid booking.
    if (waitingForDriver || eligibleInLine === 0) return;
    // Everyone in line has passed this round: start the next round.
  }

  // Every driver passed in every round: give up and give the fee back.
  await ctx.db.patch("bookings", bookingId, { status: "cancelled" });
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

/** Offer every waiting booking at a terminal (after a driver frees up or checks in). */
export async function dispatchWaiting(ctx: MutationCtx, terminalId: Id<"terminals">) {
  const waiting = await ctx.db
    .query("bookings")
    .withIndex("by_terminalId_and_status_and_pickupAt", (q) => q.eq("terminalId", terminalId).eq("status", "offering").lte("pickupAt", Date.now()))
    .take(50);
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
  await updateQueue(ctx, booking.terminalId, offer.rotation, today, (s) => decline(s, offer.driverId, config.queue.freeSkipsPerDay));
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
  await ctx.db.patch("bookings", booking._id, { status: "accepted", driverId: offer.driverId, assignedAt: Date.now() });
  await leaveLines(ctx, booking.terminalId, offer.driverId, localDate(Date.now()));
  const driver = await ctx.db.get("drivers", offer.driverId);
  const profile = driver ? await ctx.db.get("profiles", driver.profileId) : null;
  await notify(
    ctx,
    booking,
    "Driver assigned!",
    `${profile?.name ?? "Your driver"} (${driver?.vehicleDescription ?? "tricycle"}, ${driver?.plate ?? ""}) is on the way. Show trip code ${booking.tripCode}.`,
  );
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
  await ctx.db.insert("notifications", { tenantId: driver.tenantId, profileId: driver.profileId, type: "booking", title, body, bookingId, read: false });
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
  await ctx.db.patch("bookings", b._id, { status: "offering", driverId: null, assignedAt: undefined, reofferAfterRound });
  const location = await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", b._id)).unique();
  if (location) await ctx.db.delete("liveTripLocations", location._id);
  await scheduleDispatchDeadline(ctx, b._id);
  await notify(ctx, b, "Finding you another driver", body);
}

/**
 * Take a driver off duty right away (suspension): an open offer goes to the next driver without
 * using a skip, and the driver leaves both lines. An accepted trip that has not started goes back
 * to the rotation for another driver. A trip already under way is not interrupted: the dispatcher
 * can finish it on the board (see dispatch.board / requireAssistedTrip).
 */
export async function takeDriverOffDuty(ctx: MutationCtx, driver: Doc<"drivers">) {
  const open = await openOfferForDriver(ctx, driver._id);
  if (open) await ctx.db.patch("offers", open._id, { response: "expired" });
  const notStarted = await ctx.db
    .query("bookings")
    .withIndex("by_driverId_and_status", (q) => q.eq("driverId", driver._id).eq("status", "accepted"))
    .take(10);
  for (const b of notStarted) {
    await giveTripBack(ctx, b, "Your driver can no longer take this trip. We are offering it to the next driver in line.");
  }
  const today = localDate(Date.now());
  for await (const terminal of ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", driver.tenantId))) {
    await leaveLines(ctx, terminal._id, driver._id, today);
    if (open) await offerNext(ctx, open.bookingId);
    for (const b of notStarted) if (b.terminalId === terminal._id) await offerNext(ctx, b._id);
    await dispatchWaiting(ctx, terminal._id);
  }
}
