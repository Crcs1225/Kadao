import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

it("loads the super-admin fare catalog before the dispatch area exists, listing the town center", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const profile = (await admin.query(api.me.profile, {}))!;
  await t.run(async (ctx) => {
    await ctx.db.patch("profiles", profile._id, { roles: ["tourist", "super_admin"], activeRole: "tourist" });
    const terminal = (await ctx.db.query("terminals").first())!;
    await ctx.db.delete("terminals", terminal._id);
  });
  const onDate = localDate(Date.now());
  await admin.mutation(api.me.switchRole, { role: "super_admin" });
  const catalog = await admin.query(api.admin.fareTables, { onDate });
  expect(catalog.places.map(({ id }) => id)).toContain("patar");
  // The town center is listed by the name the auto-created dispatch area will get.
  expect(catalog.places.find(({ id }) => id === "terminal")?.name).toMatch(/town center$/);
});

it("uses approved directional fares and snapshots the selected pickup and drop-off", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const tourist = await signInAs(t, "tourist");
  const onDate = localDate(Date.now());
  const tenantSlug = "bolinao";
  const places = await tourist.query(api.catalog.ridePlacesForTenant, { tenantSlug });
  const resort = places.find((place) => place.id.startsWith("resort:"))!;
  const route = { from: resort.id, to: "patar" };
  const getQuote = (pair = route) => tourist.query(api.catalog.oneWayRideQuote, { tenantSlug, onDate, ...pair });
  const create = (expectedQuote?: { fareTableVersion: number; settingsVersion: number }) => tourist.mutation(internal.bookings.createRide, {
    pickup: "Ignored free text", pickupPlace: route.from, destinationSlug: route.to, pickupAt: null, expectedQuote,
  });
  const terminal = await getQuote({ from: "terminal", to: "patar" });
  expect(terminal?.fare).toBe(5000);
  expect(await getQuote()).toBeNull();
  await expect(create()).rejects.toThrow("ride_route_unavailable");

  const data = await admin.query(api.admin.fareTables, { onDate });
  const table = data.tables.find(({ version }) => version === data.inForceVersion)!;
  const entries = table.entries.map(({ destinationSlug, fare }) => ({ destinationSlug, fare }));
  const { version } = await admin.mutation(api.admin.createFareDraft, {
    effectiveFrom: onDate, entries, routes: [{ ...route, fare: 12500 }],
  });
  expect(await getQuote()).toBeNull();
  await (await signInAs(t, "superadmin")).mutation(api.admin.approveFareTable, { version, revision: 0, approvalRef: "Test approval" });

  const quote = await getQuote();
  expect(quote).toMatchObject({ fare: 12500, fareTableVersion: version });
  expect(await getQuote({ from: route.to, to: route.from })).toBeNull();
  await expect(create({ fareTableVersion: terminal!.fareTableVersion, settingsVersion: terminal!.settingsVersion })).rejects.toThrow("ride_quote_changed");
  const bookingId = await create({ fareTableVersion: quote!.fareTableVersion, settingsVersion: quote!.settingsVersion });
  expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({
    pickup: resort.name, pickupPlace: resort.id, destinationName: "Patar Beach", quote: { fare: 12500 },
  });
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

it("lets an admin add a local business and price it as a route", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const tourist = await signInAs(t, "tourist");
  const onDate = localDate(Date.now());
  const tenantSlug = "bolinao";
  const place = { name: "Test restaurant", category: "restaurant" } as const;
  await expect(tourist.mutation(api.admin.addRideCatalogPlace, place)).rejects.toThrow("forbidden");
  await admin.mutation(api.admin.addRideCatalogPlace, place);
  const places = await tourist.query(api.catalog.ridePlacesForTenant, { tenantSlug });
  const local = places.find((row) => row.name === place.name);
  expect(local).toMatchObject({ name: place.name, kind: "restaurant" });
  const params = { tenantSlug, onDate, from: "terminal", to: local!.id };
  expect(await tourist.query(api.catalog.oneWayRideQuote, params)).toBeNull();
  const fares = await admin.query(api.admin.fareTables, { onDate });
  const entries = fares.tables.find((row) => row.version === fares.inForceVersion)!.entries
    .map(({ destinationSlug, fare }) => ({ destinationSlug, fare }));
  const { version } = await admin.mutation(api.admin.createFareDraft, {
    effectiveFrom: onDate, entries, routes: [{ from: params.from, to: params.to, fare: 9000 }],
  });
  await (await signInAs(t, "superadmin")).mutation(api.admin.approveFareTable, { version, revision: 0, approvalRef: "Test approval" });
  expect(await tourist.query(api.catalog.oneWayRideQuote, params)).toMatchObject({ fare: 9000 });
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
