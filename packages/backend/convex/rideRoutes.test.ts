import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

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
  const create = (expectedQuote?: { fareTableVersion: number; settingsVersion: number }) => tourist.mutation(api.bookings.createRide, {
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
  await admin.mutation(api.admin.approveFareTable, { version, approvalRef: "Test approval" });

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
