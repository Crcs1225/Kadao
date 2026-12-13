import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.useRealTimers(); });
/** Moves the clock forward (the server throttles live points per session). */
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { giveTripBack } from "./lib/dispatch";

describe("both sides live on the map", () => {
  it("the passenger shares GPS during the ride; only the assigned driver sees it; it stops when the ride ends", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    const other = await signInAs(t, "driver02");
    const driverProfile = (await driver.query(api.me.profile, {}))!;
    const bookingId = await tourist.mutation(internal.bookings.createRide, { pickup: "Terminal", destinationSlug: "patar", pickupAt: null });
    const here = { bookingId, lat: 16.39, lng: 119.9 };
    // Before a driver accepts there is nobody to share with.
    await expect(tourist.mutation(api.bookings.shareMyLocation, here)).rejects.toThrow("trip_location_unavailable");
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", driverProfile._id)).unique())!;
      await ctx.db.patch("bookings", bookingId, { driverId: row._id, status: "accepted" });
    });
    await tourist.mutation(api.bookings.shareMyLocation, here);
    expect(await driver.query(api.bookings.driverTripMap, { bookingId })).toMatchObject({ status: "accepted", passenger: { lat: 16.39, lng: 119.9 } });
    await expect(other.query(api.bookings.driverTripMap, { bookingId })).rejects.toThrow("booking_not_found");
    await expect(tourist.mutation(api.bookings.shareMyLocation, { ...here, lat: 200 })).rejects.toThrow("invalid_trip_location");

    await tourist.mutation(api.bookings.stopSharingMyLocation, { bookingId });
    expect((await driver.query(api.bookings.driverTripMap, { bookingId }))!.passenger).toBeNull();

    // A trip can end while the passenger is still sharing.
    await tourist.mutation(api.bookings.shareMyLocation, here);
    expect((await driver.query(api.bookings.driverTripMap, { bookingId }))!.passenger).not.toBeNull();
    await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "completed" }));
    expect(await tourist.query(api.bookings.tripMap, { bookingId })).toBeNull();
    expect(await driver.query(api.bookings.driverTripMap, { bookingId })).toBeNull();
    await expect(tourist.mutation(api.bookings.shareMyLocation, here)).rejects.toThrow("trip_location_unavailable");
  });
});

it("does not transfer passenger GPS consent to a replacement driver", async () => {
  const t = await seededBackend();
  await t.mutation(internal.seed.touristDashboardExamples, {});
  const tourist = await signInAs(t, "tourist");
  const replacement = await signInAs(t, "driver02");
  const { _id: bookingId } = (await tourist.query(api.bookings.mine, {})).find((b) => b.tripCode === "BLN-WL8T")!;
  const { assignedDriverId } = (await tourist.query(api.bookings.tripMap, { bookingId }))!;
  const point = { bookingId, assignedDriverId: assignedDriverId!, sessionId: "original-consent", lat: 16.39, lng: 119.9 };
  await tourist.mutation(api.bookings.shareMyLocation, point);
  const profileId = (await replacement.query(api.me.profile, {}))!._id;
  await t.run(async (ctx) => {
    await giveTripBack(ctx, (await ctx.db.get("bookings", bookingId))!, "Finding a replacement.");
    const driver = (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).unique())!;
    await ctx.db.patch("bookings", bookingId, { status: "accepted", driverId: driver._id });
  });
  expect((await replacement.query(api.bookings.driverTripMap, { bookingId }))?.passenger).toBeNull();
  await expect(tourist.mutation(api.bookings.shareMyLocation, point)).rejects.toThrow("trip_location_unavailable");
});

it("seeds a GPS-ready demo ride and fills missing pins without making another booking", async () => {
  const t = await seededBackend();
  expect(await t.mutation(internal.seed.touristDashboardExamples, {})).toMatchObject({ tripAdded: true });
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  const booking = (await tourist.query(api.bookings.mine, {})).find((trip) => trip.tripCode === "BLN-WL8T")!;
  const pins = { pickup: { lat: 16.38886, lng: 119.89287 }, dropoff: { lat: 16.301255, lng: 119.780459 } };
  expect(await tourist.query(api.bookings.tripMap, { bookingId: booking._id })).toMatchObject(pins);
  expect(await driver.query(api.bookings.driverTripMap, { bookingId: booking._id })).toMatchObject(pins);
  await t.run((ctx) => ctx.db.patch("bookings", booking._id, { dropoffLocation: undefined }));
  expect(await t.mutation(internal.seed.touristDashboardExamples, {})).toMatchObject({ tripAdded: false });
  expect(await tourist.query(api.bookings.tripMap, { bookingId: booking._id })).toMatchObject(pins);
});

it("stopping an older sharing session preserves the latest driver and passenger positions", async () => {
  const t = await seededBackend();
  await t.mutation(internal.seed.touristDashboardExamples, {});
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  const booking = (await tourist.query(api.bookings.mine, {})).find((trip) => trip.tripCode === "BLN-WL8T")!;
  const bookingId = booking._id;
  const old = { bookingId, sessionId: "test-session-old" };
  const latest = { bookingId, sessionId: "test-session-new" };
  vi.useFakeTimers({ toFake: ["Date"] });
  await driver.mutation(api.bookings.updateLiveLocation, { ...old, lat: 16.38, lng: 119.89 });
  await tourist.mutation(api.bookings.shareMyLocation, { ...old, lat: 16.38, lng: 119.89 });
  // A new session id cannot bypass the upload throttle…
  await driver.mutation(api.bookings.updateLiveLocation, { ...latest, lat: 16.5, lng: 119.5 });
  expect(await tourist.query(api.bookings.tripMap, { bookingId })).toMatchObject({ driver: { lat: 16.38, lng: 119.89 } });
  // …but a restarted watcher takes over after the upload interval.
  advance(30_000);
  await driver.mutation(api.bookings.updateLiveLocation, { ...latest, lat: 16.39, lng: 119.88 });
  await tourist.mutation(api.bookings.shareMyLocation, { ...latest, lat: 16.40, lng: 119.87 });
  await driver.mutation(api.bookings.stopLiveLocation, old);
  await tourist.mutation(api.bookings.stopSharingMyLocation, old);
  await driver.mutation(api.bookings.stopLiveLocation, { bookingId });
  await tourist.mutation(api.bookings.stopSharingMyLocation, { bookingId });
  expect(await tourist.query(api.bookings.tripMap, { bookingId })).toMatchObject({ driver: { lat: 16.39, lng: 119.88 } });
  expect(await driver.query(api.bookings.driverTripMap, { bookingId })).toMatchObject({ passenger: { lat: 16.40, lng: 119.87 } });
  await driver.mutation(api.bookings.stopLiveLocation, latest);
  await tourist.mutation(api.bookings.stopSharingMyLocation, latest);
  expect(await tourist.query(api.bookings.tripMap, { bookingId })).toMatchObject({ driver: null });
  expect(await driver.query(api.bookings.driverTripMap, { bookingId })).toMatchObject({ passenger: null });
});

it("updates the passenger ETA as the driver approaches and switches to the drop-off after pickup", async () => {
  const t = await seededBackend();
  await t.mutation(internal.seed.touristDashboardExamples, {});
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  const booking = (await tourist.query(api.bookings.mine, {})).find((trip) => trip.tripCode === "BLN-WL8T")!;
  const ride = async () => (await tourist.query(api.live.mine, { today: "2026-12-12" }))
    .rides.find((entry) => entry.bookingId === booking._id)!;
  expect((await ride()).etaMinutes).toBeNull();

  vi.useFakeTimers({ toFake: ["Date"] });
  await driver.mutation(api.bookings.updateLiveLocation, { bookingId: booking._id, sessionId: "eta-test-first", lat: 16.35, lng: 119.89 });
  const firstEta = (await ride()).etaMinutes!;
  const pickup = (await ride()).pickup!;
  await driver.mutation(api.bookings.updateLiveLocation, { bookingId: booking._id, sessionId: "eta-test-first", ...pickup });
  expect((await ride()).etaMinutes).toBe(firstEta);
  advance(30_000);
  await driver.mutation(api.bookings.updateLiveLocation, { bookingId: booking._id, sessionId: "eta-test-latest", ...pickup });
  expect((await ride()).etaMinutes).toBe(1);
  expect(firstEta).toBeGreaterThan(1);

  await t.run((ctx) => ctx.db.patch("bookings", booking._id, { status: "in_progress" }));
  expect((await ride()).etaMinutes).toBeGreaterThan(1);
  await driver.mutation(api.bookings.stopLiveLocation, { bookingId: booking._id, sessionId: "eta-test-latest" });
  expect((await ride()).etaMinutes).toBeNull();
});

it("provides a delivery ETA when the courier and the destination have coordinates", async () => {
  const t = await seededBackend();
  await t.mutation(internal.seed.liveShowcase, {});
  const tourist = await signInAs(t, "tourist");
  const args = { today: "2026-12-12" };
  const delivery = (await tourist.query(api.live.mine, args)).deliveries.find((entry) => entry.code === "R-LIVE01")!;
  expect(delivery.etaMinutes).toBeGreaterThan(1);
  expect(delivery.vehicle).toBeTruthy();

  await t.run(async (ctx) => {
    const rider = await ctx.db.query("liveRiderLocations")
      .withIndex("by_orderId", (q) => q.eq("orderId", delivery.orderId)).unique();
    expect(rider).not.toBeNull();
    await ctx.db.patch("liveRiderLocations", rider!._id, { ...delivery.pin!, at: Date.now() });
  });
  expect((await tourist.query(api.live.mine, args)).deliveries.find((entry) => entry.orderId === delivery.orderId)?.etaMinutes).toBe(1);
});
