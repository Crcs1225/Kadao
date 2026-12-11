import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";

const HOUR = 3_600_000;

describe("suggested routes: former tour packages booked as day rides (decided 2026-12-11)", () => {
  it("a route is listed with the day ride it fits, and booked as that ride with its stops", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const [route] = await tourist.query(api.catalog.tours, { tenantSlug: "bolinao" });
    expect(route!.trip).toBe(route!.durationHours <= 4 ? "half_day" : "whole_day");

    const ride = { vehicle: "tricycle" as const, tripType: route!.trip, from: "terminal" };
    const q = await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...ride });
    if (!q || "unavailable" in q) throw new Error("no quote");
    const args = { ...ride, pickupAt: Date.now() + 3 * HOUR, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } };

    await expect(tourist.mutation(api.bookings.createCharter, { ...args, tripType: "one_way", to: "patar", routeId: route!._id })).rejects.toThrow(/route_needs_day_ride|ride_quote_changed/);
    const bookingId = await tourist.mutation(api.bookings.createCharter, { ...args, routeId: route!._id });
    const booking = await tourist.query(api.bookings.get, { bookingId });
    expect(booking).toMatchObject({ kind: "ride", tour: null, route: { name: route!.name, stops: route!.stopNames } });
    expect(booking.quote.total).toBe(q.total);
  });
});
