import { routeTrip } from "@kadao/core";
import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

/**
 * Boat trips (decided 2026-12-13): a boat operator is a driver with a boat. A boat is booked only to a spot or on a
 * suggested route labelled for boats, from its landing, at the fixed price set on it; boat bookings go only to boat
 * operators, and land rides never do.
 */

const HOUR = 3_600_000;
const TENANT = "bolinao";
const BOAT = { boatFare: 150_000, boatLanding: "Lucero boat landing", boatLandingLat: 16.4131, boatLandingLng: 119.9032 };

async function setup() {
  const t = await seededBackend();
  const { tourId } = await t.run(async (ctx) => {
    const spot = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q).filter((q) => q.eq(q.field("slug"), "patar")).first();
    await ctx.db.patch("destinations", spot!._id, BOAT);
    const tour = (await ctx.db.query("tours").collect())[0]!;
    await ctx.db.patch("tours", tour._id, { ...BOAT, boatFare: 400_000 });
    // driver01 runs a boat and is the only approved operator; driver02 is the only tricycle.
    for (const d of await ctx.db.query("drivers").collect()) {
      const username = (await ctx.db.get("profiles", d.profileId))?.username;
      if (username === "driver01") await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "boat" });
      else if (username === "driver02") await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "tricycle" });
      else if (d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
    }
    return { tourId: tour._id };
  });
  const driverIds = await t.run(async (ctx) => {
    const ids: Record<string, Id<"drivers">> = {};
    for (const d of await ctx.db.query("drivers").collect()) {
      const username = (await ctx.db.get("profiles", d.profileId))?.username;
      if (username) ids[username] = d._id;
    }
    return ids;
  });
  return { t, tourId, driverIds };
}

const offersFor = (t: Awaited<ReturnType<typeof seededBackend>>, bookingId: string) =>
  t.run((ctx) => ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId as Id<"bookings">)).collect());

describe("boat trips", () => {
  it("are priced at the spot's fixed boat price, there and back, only where a boat is offered", async () => {
    const { t } = await setup();
    const tourist = await signInAs(t, "tourist");
    const spot = await tourist.query(api.catalog.spot, { tenantSlug: TENANT, slug: "patar" });
    expect(spot?.boat).toEqual({ fare: 150_000, landing: "Lucero boat landing", landingLat: 16.4131, landingLng: 119.9032 });
    expect((await tourist.query(api.catalog.spot, { tenantSlug: TENANT, slug: "falls" }))?.boat).toBeNull();

    const quote = await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "boat", tripType: "two_way", from: "boat", to: "patar" });
    expect(quote).toMatchObject({ fare: 150_000, terms: { km: 0 } });
    expect(quote && "total" in quote ? quote.total - quote.fare : -1).toBeGreaterThanOrEqual(0);
    // Not one-way, not to a spot without a boat, and never priced by the rate card.
    expect(await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "boat", tripType: "one_way", from: "boat", to: "patar" })).toEqual({ unavailable: "boat_unavailable" });
    expect(await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "boat", tripType: "two_way", from: "boat", to: "falls" })).toEqual({ unavailable: "boat_unavailable" });
    expect(await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "boat", tripType: "half_day", from: "terminal" })).toEqual({ unavailable: "boat_unavailable" });
  });

  it("go from the landing, only to boat operators, and land rides never reach a boat", async () => {
    const { t, driverIds } = await setup();
    const tourist = await signInAs(t, "tourist");
    await (await signInAs(t, "driver01")).mutation(api.dispatch.goOnline, {});
    await (await signInAs(t, "driver02")).mutation(api.dispatch.goOnline, {});
    const pickupAt = Date.now() + 5 * HOUR;
    const quote = await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "boat", tripType: "two_way", from: "boat", to: "patar" });
    if (!quote || "unavailable" in quote) throw new Error("no boat quote");
    const bookingId = await tourist.mutation(api.bookings.createCharter, {
      vehicle: "boat", tripType: "two_way", from: "boat", to: "patar", pickupAt, returnAt: pickupAt + 3 * HOUR,
      expected: { rateVersion: quote.rateVersion, settingsVersion: quote.settingsVersion, total: quote.total },
    });
    const booking = await t.run((ctx) => ctx.db.get("bookings", bookingId as Id<"bookings">));
    expect(booking).toMatchObject({ pickup: "Lucero boat landing", pickupPlace: "boat:patar", destinationSlug: "patar", charter: { vehicle: "boat", tripType: "two_way" } });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const offers = await offersFor(t, bookingId);
    expect(offers.map((o) => o.driverId)).toEqual([driverIds.driver01]);

    const land = await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "tricycle", tripType: "half_day", from: "terminal" });
    if (!land || "unavailable" in land) throw new Error("no land quote");
    const landId = await tourist.mutation(api.bookings.createCharter, {
      vehicle: "tricycle", tripType: "half_day", from: "terminal", pickupAt: pickupAt + 10 * HOUR,
      expected: { rateVersion: land.rateVersion, settingsVersion: land.settingsVersion, total: land.total },
    });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: landId, method: "gcash" });
    expect((await offersFor(t, landId)).some((o) => o.driverId === driverIds.driver01)).toBe(false);
  });

  it("on a boat route are a fixed-price day trip from its landing, with no cash extras", async () => {
    const { t, tourId } = await setup();
    const tourist = await signInAs(t, "tourist");
    const route = (await tourist.query(api.catalog.tours, { tenantSlug: TENANT })).find((r) => r._id === tourId)!;
    expect(route.boat).toMatchObject({ fare: 400_000, landing: "Lucero boat landing" });
    const trip = routeTrip(route.durationHours);
    const other = trip === "half_day" ? "whole_day" : "half_day";
    expect(await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "boat", tripType: other, from: "boat", route: tourId })).toEqual({ unavailable: "route_needs_day_ride" });
    const quote = await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "boat", tripType: trip, from: "boat", route: tourId });
    if (!quote || "unavailable" in quote) throw new Error("no boat route quote");
    expect(quote).toMatchObject({ fare: 400_000, terms: { km: 0, hours: route.durationHours } });
    const bookingId = await tourist.mutation(api.bookings.createCharter, {
      vehicle: "boat", tripType: trip, from: "boat", routeId: tourId, pickupAt: Date.now() + 5 * HOUR,
      expected: { rateVersion: quote.rateVersion, settingsVersion: quote.settingsVersion, total: quote.total },
    });
    const booking = await t.run((ctx) => ctx.db.get("bookings", bookingId as Id<"bookings">));
    expect(booking).toMatchObject({ pickup: "Lucero boat landing", dropoffName: `Boat trip: ${route.name}`, tourId, charter: { vehicle: "boat", tripType: trip } });
    expect(booking!.charter!.overtimePerHour).toBeUndefined();
  });

  it("are labelled by the Super Admin with all four boat fields, or none", async () => {
    const { t } = await setup();
    const superAdmin = await signInAs(t, "superadmin");
    const falls = await t.run(async (ctx) => (await ctx.db.query("destinations").filter((q) => q.eq(q.field("slug"), "falls")).first())!._id);
    await expect(superAdmin.mutation(api.data.update, { table: "destinations", id: falls, values: { boatFare: 90_000 } })).rejects.toThrow(/boatFare/);
    expect(await superAdmin.mutation(api.data.update, { table: "destinations", id: falls, values: BOAT })).toEqual({ changed: 4 });
    expect(await superAdmin.mutation(api.data.update, { table: "destinations", id: falls, values: { boatFare: null, boatLanding: null, boatLandingLat: null, boatLandingLng: null } })).toEqual({ changed: 4 });
    const row = await t.run((ctx) => ctx.db.get("destinations", falls));
    expect(row?.boatFare ?? null).toBeNull();
    expect(row?.boatLanding).toBeUndefined();
  });
});
