import { DEFAULT_RATE_CARD, MAX_CHARTER_RETURN_HOURS, VEHICLE_TYPES, type LandVehicle } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { DRIVER_VEHICLE } from "./lib/dispatch";
import { demoPaymentsEnabled } from "./lib/gateway";
import { addNotification } from "./lib/notifications";
import { ridePlaces } from "./lib/rideRoutes";
import { canBrowseService, enabledServices, operationsVersionInForce, requireOpenService, tenantBySlug } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";
import { rateCardFor } from "./rideRates";
import { landVehicle, tripType } from "./schema";

/**
 * Ride requests (decided 2026-12-16). While no ride can be booked yet (settings or rates not published, or no
 * approved driver for the vehicle) a tourist still chooses the trip and saves it. It is not a booking: no price, no
 * payment, no driver. Kadao tells them once when that vehicle can be booked, then they book and pay as usual.
 */

const MAX_WAITING = 3;
const KEEP_DAYS = 90;
const KEEP_AFTER_REMINDER_DAYS = 7;
const REMIND_BATCH = 100;
const COUNT_LIMIT = 1000;

/** Land vehicles a tourist can book and pay for now: settings and rates in force, and an approved driver. */
async function openVehicles(ctx: QueryCtx, tenant: Doc<"tenants">): Promise<LandVehicle[]> {
  const [settings, rates] = await Promise.all([operationsVersionInForce(ctx, tenant._id, localDate(Date.now())), rateCardFor(ctx, tenant._id)]);
  if (!settings || (rates.version === 0 && !demoPaymentsEnabled())) return [];
  const enabled = VEHICLE_TYPES.filter((type) => rates.card.vehicles[type].enabled);
  const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(500);
  return enabled.filter((type) => drivers.some((d) => d.vehicle === DRIVER_VEHICLE[type]));
}

/** Which vehicles can be booked now. Empty: the booking page offers to save the ride instead. */
export const available = query({
  args: { tenantSlug: v.string() },
  returns: v.array(landVehicle),
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    return (await canBrowseService(ctx, tenant, "rides")) ? await openVehicles(ctx, tenant) : [];
  },
});

/** Save a ride and be told when it can be booked. Saving the same ride again changes nothing. */
export const save = mutation({
  args: {
    vehicle: landVehicle, tripType, from: v.string(), to: v.optional(v.string()),
    pickupAt: v.number(), returnAt: v.optional(v.number()),
  },
  returns: v.id("rideRequests"),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "booking:create");
    await requireOpenService(ctx, me.tenantId, "rides");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    if ((await openVehicles(ctx, tenant)).includes(args.vehicle)) throw new ConvexError({ code: "ride_available_now" });

    const needsDropoff = args.tripType === "one_way" || args.tripType === "two_way";
    const places = await ridePlaces(ctx, me.tenantId);
    const from = places.find((p) => p.id === args.from);
    const to = needsDropoff ? places.find((p) => p.id === args.to) : undefined;
    if (!from || (needsDropoff && (!to || to.id === from.id))) throw new ConvexError({ code: "ride_route_unavailable" });

    const now = Date.now();
    const { card } = await rateCardFor(ctx, me.tenantId);
    if (!Number.isSafeInteger(args.pickupAt) || args.pickupAt < now) throw new ConvexError({ code: "ride_too_soon", minutes: card.minLeadMinutes });
    if (args.pickupAt > now + Math.max(card.bookAheadDays, DEFAULT_RATE_CARD.bookAheadDays) * DAY_MS) throw new ConvexError({ code: "advance_booking_unavailable" });
    const returnAt = args.tripType === "two_way" ? args.returnAt : undefined;
    if (args.tripType === "two_way" && (returnAt === undefined || !Number.isSafeInteger(returnAt) || returnAt <= args.pickupAt || returnAt > args.pickupAt + MAX_CHARTER_RETURN_HOURS * 3_600_000)) {
      throw new ConvexError({ code: "invalid_return_time" });
    }

    const mine = await ctx.db.query("rideRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).take(100);
    const waiting = mine.filter((r) => r.notifiedAt === undefined);
    const same = waiting.find((r) => r.vehicle === args.vehicle && r.tripType === args.tripType && r.from === from.id && r.to === to?.id && r.pickupAt === args.pickupAt && r.returnAt === returnAt);
    if (same) return same._id;
    if (waiting.length >= MAX_WAITING) throw new ConvexError({ code: "too_many_ride_requests" });
    return await ctx.db.insert("rideRequests", {
      tenantId: me.tenantId, profileId: me._id, vehicle: args.vehicle, tripType: args.tripType,
      from: from.id, fromName: from.name, ...(to ? { to: to.id, toName: to.name } : {}),
      pickupAt: args.pickupAt, ...(returnAt !== undefined ? { returnAt } : {}),
    });
  },
});

/** The signed-in tourist's saved rides, newest first. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("rideRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(20);
    return rows.map((r) => ({
      id: r._id, vehicle: r.vehicle, tripType: r.tripType, from: r.from, fromName: r.fromName, to: r.to ?? null, toName: r.toName ?? null,
      pickupAt: r.pickupAt, returnAt: r.returnAt ?? null, notified: r.notifiedAt !== undefined,
    }));
  },
});

export const remove = mutation({
  args: { requestId: v.id("rideRequests") },
  returns: v.null(),
  handler: async (ctx, { requestId }) => {
    const me = await requirePermission(ctx, "booking:create");
    const row = await ctx.db.get("rideRequests", requestId);
    if (row && row.profileId === me._id) await ctx.db.delete("rideRequests", row._id);
    return null;
  },
});

/** Admins: how many saved rides wait, and where they go most. Never who. */
export const demand = query({
  args: {},
  returns: v.object({ waiting: v.number(), places: v.array(v.object({ name: v.string(), count: v.number() })) }),
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const byPlace = new Map<string, number>();
    let waiting = 0;
    for (const vehicle of VEHICLE_TYPES) {
      const rows = await ctx.db.query("rideRequests").withIndex("by_tenantId_and_vehicle_and_notifiedAt", (q) =>
        q.eq("tenantId", me.tenantId).eq("vehicle", vehicle).eq("notifiedAt", undefined)).take(COUNT_LIMIT);
      waiting += rows.length;
      for (const r of rows) if (r.toName) byPlace.set(r.toName, (byPlace.get(r.toName) ?? 0) + 1);
    }
    const places = [...byPlace].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 5);
    return { waiting, places };
  },
});

/** Every 10 minutes: tell people whose vehicle can now be booked. One notice per person, however many rides they saved. */
export const remind = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    for (const tenant of await ctx.db.query("tenants").take(50)) {
      if (!enabledServices(tenant).rides) continue;
      const told = new Set<Id<"profiles">>();
      for (const vehicle of await openVehicles(ctx, tenant)) {
        const rows = await ctx.db.query("rideRequests").withIndex("by_tenantId_and_vehicle_and_notifiedAt", (q) =>
          q.eq("tenantId", tenant._id).eq("vehicle", vehicle).eq("notifiedAt", undefined)).take(REMIND_BATCH);
        for (const r of rows) {
          await ctx.db.patch("rideRequests", r._id, { notifiedAt: now });
          if (told.has(r.profileId)) continue;
          told.add(r.profileId);
          const trip = r.toName ? `${r.fromName} to ${r.toName}` : `the ride from ${r.fromName}`;
          await addNotification(ctx, {
            tenantId: tenant._id, profileId: r.profileId, rideRequest: r._id, title: "You can book your ride now",
            body: r.pickupAt > now
              ? `Rides are open. Book ${trip} now: your saved ride is not booked until you pay.`
              : `Rides are open. The time you saved for ${trip} has passed. Choose a new time and book.`,
          });
        }
      }
    }
    return null;
  },
});

/** Daily: saved rides go 7 days after the reminder, or 90 days after they were saved. */
export const purgeOld = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const old = await ctx.db.query("rideRequests").withIndex("by_creation_time", (q) => q.lt("_creationTime", now - KEEP_DAYS * DAY_MS)).take(500);
    const reminded = await ctx.db.query("rideRequests").withIndex("by_notifiedAt", (q) => q.gt("notifiedAt", 0).lt("notifiedAt", now - KEEP_AFTER_REMINDER_DAYS * DAY_MS)).take(500);
    for (const id of new Set([...old, ...reminded].map((r) => r._id))) await ctx.db.delete("rideRequests", id);
    return null;
  },
});
