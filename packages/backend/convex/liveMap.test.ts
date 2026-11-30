import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

describe("both sides live on the map", () => {
  it("the passenger shares GPS during the ride; only the assigned driver sees it; it stops when the ride ends", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    const other = await signInAs(t, "driver02");
    const driverProfile = (await driver.query(api.me.profile, {}))!;
    const bookingId = await tourist.mutation(api.bookings.createRide, { pickup: "Terminal", destinationSlug: "patar", pickupAt: null });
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

    await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "completed" }));
    expect(await driver.query(api.bookings.driverTripMap, { bookingId })).toBeNull();
    await expect(tourist.mutation(api.bookings.shareMyLocation, here)).rejects.toThrow("trip_location_unavailable");
  });
});
