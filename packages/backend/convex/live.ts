import { tripDistanceKm, type TripPoint } from "@kadao/core";
import { v } from "convex/values";

import { query } from "./_generated/server";
import { requirePermission } from "./lib/auth";

function estimateDriveMinutes(from: TripPoint, to: TripPoint) {
  // An effective speed for a rough straight-line estimate. This does not use traffic or road routing.
  const effectiveKmPerHour = 18;
  return Math.max(1, Math.ceil(tripDistanceKm(from, to) / effectiveKmPerHour * 60));
}

/**
 * The tourist's live view: everything happening now, with the points to draw on one map.
 * Rides and tours: pickup, drop-off and the driver's live position (driver on the way, or on the
 * trip). Restaurant deliveries: the rider's live position. Other active things (food being cooked
 * or ready, a stay checked in, a guide tour today) are listed without a moving pin.
 */

export const mine = query({
  // The app passes its Manila date: queries never read the clock (they would not refresh when time passes).
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requirePermission(ctx, "booking:create");

    const rides = [];
    for (const status of ["offering", "accepted", "in_progress"] as const) {
      const rows = await ctx.db.query("bookings").withIndex("by_touristId_and_status", (q) => q.eq("touristId", me._id).eq("status", status)).take(10);
      for (const b of rows) {
        if (status === "offering" && b.dispatchScheduled) continue; // scheduled for later: not live yet
        const live = status === "offering" ? null : await ctx.db.query("liveTripLocations").withIndex("by_bookingId", (q) => q.eq("bookingId", b._id)).unique();
        const driver = b.driverId ? await ctx.db.get("drivers", b.driverId) : null;
        const driverProfile = driver ? await ctx.db.get("profiles", driver.profileId) : null;
        const driverPoint = live && live.driverId === b.driverId ? { lat: live.lat, lng: live.lng, at: live.updatedAt } : null;
        const destination = status === "accepted" ? b.pickupLocation : b.dropoffLocation;
        rides.push({
          bookingId: b._id, kind: b.kind, status,
          headline: status === "offering" ? "Finding your driver" : status === "accepted" ? "Your driver is on the way" : `On the way to ${b.dropoffName ?? "your destination"}`,
          pickupName: b.pickup, dropoffName: b.dropoffName ?? null, tripCode: status === "accepted" ? b.tripCode : null,
          pickup: b.pickupLocation ?? null, dropoff: b.dropoffLocation ?? null,
          driver: driverPoint,
          etaMinutes: driverPoint && destination ? estimateDriveMinutes(driverPoint, destination) : null,
          driverName: driverProfile ? driverProfile.name.split(/\s+/)[0] : null, plate: driver?.plate ?? null, vehicle: driver?.vehicleDescription ?? null,
        });
      }
    }

    const deliveries = [];
    const kitchen = [];
    const orders = await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).order("desc").take(30);
    for (const o of orders) {
      if (!["confirmed", "preparing", "cooking", "ready", "out_for_delivery"].includes(o.status)) continue;
      const r = await ctx.db.get("restaurants", o.restaurantId);
      if (o.status === "out_for_delivery") {
        const rider = o.riderId ? await ctx.db.get("restaurantRiders", o.riderId) : null;
        deliveries.push({
          orderId: o._id, code: o.code, restaurant: r?.name ?? "Restaurant", address: o.deliveryAddress ?? "", pin: o.deliveryPin ?? null,
          riderName: rider?.name ?? null, plate: rider?.plate ?? null, riderPhone: rider?.phone ?? null,
          vehicle: rider?.vehicle ?? null,
          rider: o.riderLocation ?? null,
          etaMinutes: o.riderLocation && o.deliveryPin ? estimateDriveMinutes(o.riderLocation, o.deliveryPin) : null,
        });
      } else if (o.date === today || o.status === "cooking" || o.status === "ready") {
        kitchen.push({ orderId: o._id, code: o.code, restaurant: r?.name ?? "Restaurant", status: o.status, fulfillment: o.fulfillment ?? "dine_in", time: o.time });
      }
    }

    return { rides, deliveries, kitchen };
  },
});
