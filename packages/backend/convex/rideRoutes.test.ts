import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

it("lists ride places before the dispatch area exists, including the town center", async () => {
  const t = await seededBackend();
  await t.run(async (ctx) => {
    const terminal = (await ctx.db.query("terminals").first())!;
    await ctx.db.delete("terminals", terminal._id);
  });
  const places = await t.query(api.catalog.ridePlacesForTenant, { tenantSlug: "bolinao" });
  expect(places.map(({ id }) => id)).toContain("patar");
  // The town center is listed by the name the auto-created dispatch area will get.
  expect(places.find(({ id }) => id === "terminal")?.name).toMatch(/town center$/);
});

it("publishes an owner's resort pin to the ride catalog and supports clearing it", async () => {
  const t = await seededBackend();
  const resortOwner = await signInAs(t, "resort");
  const tourist = await signInAs(t, "tourist");
  const onDate = localDate(Date.now());
  const { resort } = await resortOwner.query(api.resorts.dashboard, { onDate });
  const listPlaces = () => tourist.query(api.catalog.ridePlacesForTenant, { tenantSlug: "bolinao" });
  const location = { lat: 16.35603, lng: 119.81321 };
  await expect(tourist.mutation(api.resorts.setLocation, { location })).rejects.toThrow("forbidden");
  await expect(resortOwner.mutation(api.resorts.setLocation, { location: { lat: 91, lng: 119 } })).rejects.toThrow("invalid_resort_location");
  await resortOwner.mutation(api.resorts.setLocation, { location });
  expect(await listPlaces()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "landmark:public-market", location: { lat: 16.38831, lng: 119.89423 } }),
    expect.objectContaining({ id: `resort:${resort._id}`, location }),
  ]));
  await resortOwner.mutation(api.resorts.setLocation, { location: null });
  expect((await listPlaces()).find((place) => place.id === `resort:${resort._id}`)?.location).toBeUndefined();
});

it("lets an owner or an admin pin a restaurant, which then shows on the map and can be ridden to", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  const admin = await signInAs(t, "admin");
  const tourist = await signInAs(t, "tourist");
  const tenantSlug = "bolinao";
  const location = { lat: 16.3868, lng: 119.8911 };
  const { restaurant } = (await owner.query(api.restaurants.mine, {}))!;
  const id = `restaurant:${restaurant._id}`;
  const ridePlace = async () => (await tourist.query(api.catalog.ridePlacesForTenant, { tenantSlug })).find((place) => place.id === id);
  const listed = async () => (await tourist.query(api.restaurants.list, { tenantSlug, paginationOpts: { numItems: 24, cursor: null } })).page.find((r) => r._id === restaurant._id);

  // No pin yet: still listed, never placed by its address.
  expect((await listed())?.location).toBeNull();
  expect(await ridePlace()).toBeUndefined();

  await expect(tourist.mutation(api.restaurants.setLocation, { location })).rejects.toThrow("forbidden");
  await expect(owner.mutation(api.restaurants.adminSetLocation, { restaurantId: restaurant._id, location })).rejects.toThrow("forbidden");
  // Latitude and longitude the wrong way round.
  await expect(owner.mutation(api.restaurants.setLocation, { location: { lat: location.lng, lng: location.lat } })).rejects.toThrow("invalid_restaurant_location");

  await owner.mutation(api.restaurants.setLocation, { location });
  expect((await listed())?.location).toEqual(location);
  expect(await ridePlace()).toMatchObject({ name: restaurant.name, kind: "restaurant", location });
  expect(await tourist.query(api.rideRates.quote, { tenantSlug, vehicle: "tricycle", tripType: "one_way", from: "patar", to: id })).toMatchObject({ fare: expect.any(Number) });

  const moved = { lat: 16.387, lng: 119.892 };
  await admin.mutation(api.restaurants.adminSetLocation, { restaurantId: restaurant._id, location: moved });
  expect((await owner.query(api.restaurants.mine, {}))!.restaurant.location).toEqual(moved);
  // Hidden from tourists: no rides to it either.
  await admin.mutation(api.restaurants.setStatus, { restaurantId: restaurant._id, status: "suspended" });
  expect(await ridePlace()).toBeUndefined();
  await admin.mutation(api.restaurants.setStatus, { restaurantId: restaurant._id, status: "approved" });
  await owner.mutation(api.restaurants.setLocation, { location: null });
  expect(await ridePlace()).toBeUndefined();
});

it("lets an admin add a local business that tourists can book a ride to", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const tourist = await signInAs(t, "tourist");
  const tenantSlug = "bolinao";
  const place = { name: "Test restaurant", category: "restaurant", location: { lat: 16.3801, lng: 119.8902 } } as const;
  await expect(tourist.mutation(api.admin.addRideCatalogPlace, place)).rejects.toThrow("forbidden");
  await admin.mutation(api.admin.addRideCatalogPlace, place);
  const places = await tourist.query(api.catalog.ridePlacesForTenant, { tenantSlug });
  const local = places.find((row) => row.name === place.name);
  expect(local).toMatchObject({ name: place.name, kind: "restaurant" });
  const quote = await tourist.query(api.rideRates.quote, { tenantSlug, vehicle: "tricycle", tripType: "one_way", from: "patar", to: local!.id });
  expect(quote).toMatchObject({ fare: expect.any(Number) });
});

it("snapshots stop pins and shares only the assigned driver's latest point during the trip", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  const unrelatedDriver = await signInAs(t, "driver02");
  const driverProfile = await driver.query(api.me.profile, {});
  const bookingId = await tourist.mutation(internal.bookings.createRide, {
    pickup: "Terminal", pickupPlace: "terminal", destinationSlug: "patar", pickupAt: null,
  });

  const point = { bookingId, lat: 16.38, lng: 119.89 };
  expect(await tourist.query(api.bookings.tripMap, { bookingId })).toBeNull();
  await t.run(async (ctx) => {
    const row = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", driverProfile!._id)).unique();
    await ctx.db.patch("bookings", bookingId, { driverId: row!._id, status: "accepted" });
  });

  await expect(unrelatedDriver.mutation(api.bookings.updateLiveLocation, point)).rejects.toThrow("booking_not_found");
  await expect(unrelatedDriver.query(api.bookings.tripMap, { bookingId })).rejects.toThrow("booking_not_found");
  await driver.mutation(api.bookings.updateLiveLocation, point);
  expect(await tourist.query(api.bookings.tripMap, { bookingId })).toMatchObject({
    pickup: { lat: 16.38886, lng: 119.89287 },
    dropoff: { lat: 16.301255, lng: 119.780459 },
    driver: { lat: point.lat, lng: point.lng },
  });
  await driver.mutation(api.bookings.stopLiveLocation, { bookingId });
  expect(await tourist.query(api.bookings.tripMap, { bookingId })).toMatchObject({ driver: null });
  await driver.mutation(api.bookings.updateLiveLocation, point);
  await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "completed" }));
  expect(await tourist.query(api.bookings.tripMap, { bookingId })).toBeNull();
  await expect(driver.mutation(api.bookings.updateLiveLocation, point)).rejects.toThrow("trip_location_unavailable");
});
