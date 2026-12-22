import { describeError, tripCodeCheck } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { cashFor, endAssignedTrip, ownTrip, startAssignedTrip } from "./dispatch";
import { audit } from "./lib/audit";
import { optionalProfile, requireProfile } from "./lib/auth";
import { activeBookingForDriver, manilaWhen, upcomingCharters } from "./lib/dispatch";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";

/**
 * Trips that keep working without signal (P1-09, R-17). The phone keeps `mine` and, when the driver starts or ends a
 * trip, saves the step and sends it here as soon as it can: at once with signal, or much later. The server's state
 * wins: a step that no longer fits is refused, and if it is old news an admin is told, because the ride really happened.
 */

const MAX_KEPT = 5;
/** Older than this, the step was taken without signal. */
const LATE_MS = 2 * 60_000;

const step = v.union(
  v.object({ kind: v.literal("start"), bookingId: v.id("bookings"), tripCode: v.string(), secret: v.optional(v.string()) }),
  v.object({ kind: v.literal("end"), bookingId: v.id("bookings"), cashShown: v.number(), secret: v.optional(v.string()), passengerLeft: v.optional(v.boolean()) }),
);

async function placeName(ctx: QueryCtx, b: Doc<"bookings">) {
  if (b.dropoffName) return b.dropoffName;
  const slug = b.destinationSlug;
  const spot = slug ? await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", b.tenantId).eq("slug", slug)).unique() : null;
  return spot?.name ?? (b.tourId ? (await ctx.db.get("tours", b.tourId))?.name : null) ?? "";
}

/** What the phone keeps for the rides the signed-in person has a driver (or passenger) for. No more than the trip needs. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await optionalProfile(ctx);
    if (!me) return null;
    const base = async (b: Doc<"bookings">) => ({ bookingId: b._id, status: b.status, pickup: b.pickup, pickupAt: b.pickupAt ?? null, destination: await placeName(ctx, b), cashDue: cashFor(b) });
    if (me.activeRole === "driver") {
      const driver = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique();
      if (!driver) return { owner: me._id, role: "driver" as const, trips: [] };
      const active = await activeBookingForDriver(ctx, driver._id);
      const rows = [...(active ? [active] : []), ...(await upcomingCharters(ctx, driver._id))].slice(0, MAX_KEPT);
      return { owner: me._id, role: "driver" as const, trips: await Promise.all(rows.map(async (b) => {
        const guest = await ctx.db.get("profiles", b.touristId);
        // Never the code itself: the passenger showing it is the proof that they are there.
        return { ...(await base(b)), who: guest?.name.split(" ")[0] ?? "Tourist", phone: guest?.phone ?? null, vehicle: null, tripCode: null, qrSecret: null, codeCheck: tripCodeCheck(b._id, b.tripCode) };
      })) };
    }
    if (me.activeRole !== "tourist") return { owner: me._id, role: null, trips: [] };
    const rows = (await Promise.all((["in_progress", "accepted"] as const).map((status) =>
      ctx.db.query("bookings").withIndex("by_touristId_and_status", (q) => q.eq("touristId", me._id).eq("status", status)).take(20)))).flat()
      .sort((a, z) => (a.pickupAt ?? 0) - (z.pickupAt ?? 0)).slice(0, MAX_KEPT);
    return { owner: me._id, role: "tourist" as const, trips: await Promise.all(rows.map(async (b) => {
      const driver = b.driverId ? await ctx.db.get("drivers", b.driverId) : null;
      const person = driver ? await ctx.db.get("profiles", driver.profileId) : null;
      return { ...(await base(b)), who: person?.name ?? "Your driver", phone: person?.phone ?? null, vehicle: driver ? `${driver.vehicleDescription} · ${driver.plate}` : null, tripCode: b.tripCode, qrSecret: b.qrSecret ?? null, codeCheck: null };
    })) };
  },
});

const eventId = (s: { kind: "start" | "end"; bookingId: string }) => `${s.bookingId}:${s.kind}`;

/** One step in its own transaction: if it is refused, nothing of it stays. */
export const apply = internalMutation({
  args: { step, at: v.number() },
  handler: async (ctx, args) => {
    const s = args.step;
    const { booking, driver } = await ownTrip(ctx, s.bookingId, s.kind === "end");
    // Sent before, but the phone never heard back.
    if (await ctx.db.query("tripEvents").withIndex("by_clientEventId", (q) => q.eq("clientEventId", eventId(s))).first()) return null;
    const events = await ctx.db.query("tripEvents").withIndex("by_bookingId", (q) => q.eq("bookingId", booking._id)).take(100);
    const started = events.find((e) => e.type === "trip_started")?.occurredAt;
    // The phone's clock may be wrong: never before the driver had the ride (or started it), never in the future.
    const at = Math.min(Date.now(), Math.max(args.at, booking.assignedAt ?? booking._creationTime, started ?? 0));
    return s.kind === "start"
      ? await startAssignedTrip(ctx, booking, s.tripCode, eventId(s), { secret: s.secret }, at)
      : await endAssignedTrip(ctx, booking, driver, eventId(s), s.cashShown, { secret: s.secret, passengerLeft: s.passengerLeft }, at);
  },
});

type Refusal = { code: string } & Record<string, unknown>;

/** Save a driver's step. Never throws for a refused step, so the phone can drop it and show the server's state. */
export const save = mutation({
  args: { step, at: v.number() },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), error: v.any(), reported: v.boolean() })),
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    let error: Refusal;
    try {
      const wrong: { wrongTripCode: { attemptsLeft: number } } | null = await ctx.runMutation(internal.tripSync.apply, args);
      if (!wrong) return { ok: true as const };
      error = { code: wrong.wrongTripCode.attemptsLeft > 0 ? "wrong_trip_code" : "trip_code_locked" };
    } catch (e) {
      if (!(e instanceof ConvexError)) throw e;
      error = e.data as Refusal;
    }
    const booking = await ctx.db.get("bookings", args.step.bookingId);
    const reported = Date.now() - args.at > LATE_MS && booking?.tenantId === me.tenantId;
    if (reported) {
      const did = args.step.kind === "start" ? "started" : "ended";
      const what = `${did} trip ${booking.tripCode} without signal at ${manilaWhen(args.at)}, but Kadao could not save it: ${describeError(error)}`;
      await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin"], "Check a trip run without signal", `${me.name}${me.phone ? ` (${me.phone})` : ""} ${what} Call the driver and the passenger.`);
      await addNotification(ctx, { tenantId: me.tenantId, profileId: me._id, title: "Kadao checks your trip", body: `You ${what} Kadao was told and will call you.` });
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "trip.offline_step_refused", entity: "bookings", entityId: booking._id, detail: `${args.step.kind}: ${error.code}` });
    }
    return { ok: false as const, error, reported };
  },
});
