import { DEFAULT_RATE_CARD, oneWayFare, roadKm } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

/**
 * Private charter rides (decided 2026-12-07): Kadao's own per-km price, paid in full online, booked
 * ahead, the same driver both ways, and the driver paid their share by Kadao (no cash fare).
 */

const HOUR = 3_600_000;
const TENANT = "bolinao";
type Client = Awaited<ReturnType<typeof signInAs>>;

async function quoteFor(c: Client, input: { vehicle: "tricycle" | "motorcycle" | "car"; tripType: "one_way" | "two_way" | "half_day" | "whole_day"; from: string; to?: string }) {
  const q = await c.query(api.rideRates.quote, { tenantSlug: TENANT, ...input });
  if (!q || "unavailable" in q) throw new Error(`no quote: ${JSON.stringify(q)}`);
  return q;
}

async function book(c: Client, input: Parameters<typeof quoteFor>[1], pickupAt = Date.now() + 3 * HOUR, returnAt?: number) {
  const q = await quoteFor(c, input);
  const bookingId = await c.mutation(api.bookings.createCharter, {
    ...input, pickupAt, ...(returnAt ? { returnAt } : {}),
    expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total },
  });
  return { bookingId, q };
}

afterEach(() => vi.useRealTimers());

describe("private charter rides", () => {
  it("prices one-way by road distance from the rate card, and two-way as both ways", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const places = await tourist.query(api.catalog.ridePlacesForTenant, { tenantSlug: TENANT });
    const from = places.find((p) => p.id === "terminal")!;
    const to = places.find((p) => p.id === "patar")!;
    const km = roadKm(from.location!, to.location!, DEFAULT_RATE_CARD.roadFactor);
    const fare = oneWayFare(DEFAULT_RATE_CARD.vehicles.tricycle, km);

    const oneWay = await quoteFor(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" });
    expect(oneWay).toMatchObject({ fare, total: fare + oneWay.bookingFee, rateVersion: 0, terms: { km } });
    const twoWay = await quoteFor(tourist, { vehicle: "tricycle", tripType: "two_way", from: "terminal", to: "patar" });
    expect(twoWay.fare).toBe(2 * fare);
    expect(twoWay.terms).toMatchObject({ waitingFreeMinutes: 120 });
    const halfDay = await quoteFor(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" });
    expect(halfDay).toMatchObject({ fare: DEFAULT_RATE_CARD.vehicles.tricycle.halfDay.price, terms: { hours: 4, includedKm: 30 } });

    // Motorcycles and cars are "coming soon"; the same place twice is not a ride.
    expect(await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "car", tripType: "one_way", from: "terminal", to: "patar" })).toEqual({ unavailable: "vehicle_coming_soon" });
    expect(await tourist.query(api.rideRates.quote, { tenantSlug: TENANT, vehicle: "tricycle", tripType: "one_way", from: "patar", to: "patar" })).toEqual({ unavailable: "ride_route_unavailable" });
  });

  it("is booked ahead only, at the price shown, with a valid way back", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const ride = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
    const q = await quoteFor(tourist, ride);
    const expected = { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total };
    await expect(tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt: Date.now() + 30 * 60_000, expected })).rejects.toThrow(/ride_too_soon/);
    await expect(tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt: Date.now() + 30 * 24 * HOUR, expected })).rejects.toThrow(/advance_booking_unavailable/);
    await expect(tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt: Date.now() + 3 * HOUR, expected: { ...expected, total: 1 } })).rejects.toThrow(/ride_quote_changed/);
    const pickupAt = Date.now() + 3 * HOUR;
    await expect(tourist.mutation(api.bookings.createCharter, { ...ride, tripType: "two_way", pickupAt, expected })).rejects.toThrow(/ride_quote_changed|invalid_return_time/);

    const { bookingId } = await book(tourist, { ...ride, tripType: "two_way" }, pickupAt, pickupAt + 3 * HOUR);
    const booking = await tourist.query(api.bookings.get, { bookingId });
    expect(booking).toMatchObject({ status: "pending_payment", returnLeg: null, charter: { vehicle: "tricycle", tripType: "two_way", returnAt: pickupAt + 3 * HOUR }, quote: { prepaid: true } });
  });

  it("is paid in full online, offered to drivers ahead, and its driver is owed the whole share (no cash)", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    const admin = await signInAs(t, "admin");
    await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
    const { bookingId, q } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" });

    const paid = await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    expect(paid).toMatchObject({ status: "paid", charged: q.total });
    // Scheduled about an hour before pickup, not at once.
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "offering", dispatchScheduled: true });
    // The scheduled time comes (an hour before pickup): the ride goes to the driver line.
    vi.useFakeTimers({ now: Date.now() + 2 * HOUR + 5 * 60_000, toFake: ["Date"] });
    await t.mutation(internal.bookings.dispatchScheduledRide, { bookingId });

    const home = await driver.query(api.dispatch.driverHome, { onDate: new Date(Date.now() + 8 * HOUR).toISOString().slice(0, 10) });
    expect(home.offer).toMatchObject({ bookingId, prepaid: true, feeShare: q.driverShare, charter: { tripType: "one_way" } });
    await driver.mutation(api.dispatch.respond, { offerId: home.offer!.offerId, accept: true });
    const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
    await driver.mutation(api.dispatch.startTrip, { bookingId, tripCode, clientEventId: `${bookingId}:start` });
    // No cash changes hands: the amount the driver confirms is zero.
    await expect(driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end`, cashShown: q.fare })).rejects.toThrow(/cash_amount_changed/);
    await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end`, cashShown: 0 });

    const driverId = (await t.run((ctx) => ctx.db.get("bookings", bookingId as Id<"bookings">)))!.driverId!;
    const owedBefore = 0;
    const row = (await admin.query(api.driverSettlements.overview, {})).find((r) => r.driverId === driverId)!;
    // The whole driver share (fare included) is owed by Kadao, on top of anything owed before.
    expect(row.owed - owedBefore).toBeGreaterThanOrEqual(q.driverShare);
  });

  it("is offered only to drivers with the vehicle booked", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
    // driver01 drives a motorbike today: a tricycle charter must not reach them.
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique();
      const row = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile!._id)).unique();
      await ctx.db.patch("drivers", row!._id, { vehicle: "motorbike" });
    });
    const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    vi.useFakeTimers({ now: Date.now() + 2 * HOUR + 5 * 60_000, toFake: ["Date"] });
    await t.mutation(internal.bookings.dispatchScheduledRide, { bookingId });
    const offers = await t.run((ctx) => ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId as Id<"bookings">)).collect());
    const driver01 = await t.run(async (ctx) => {
      const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique();
      return (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile!._id)).unique())!._id;
    });
    expect(offers.some((o) => o.driverId === driver01)).toBe(false);
  });

  it("only the Super Admin publishes rates, checked, and new bookings use them", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const superAdmin = await signInAs(t, "superadmin");
    const tourist = await signInAs(t, "tourist");
    const card = structuredClone(DEFAULT_RATE_CARD);
    card.vehicles.tricycle.halfDay.price = 90_000;
    await expect(admin.mutation(api.rideRates.publish, { card, expectedVersion: 0 })).rejects.toThrow(/forbidden/);
    const broken = structuredClone(card);
    broken.vehicles.tricycle.enabled = false;
    await expect(superAdmin.mutation(api.rideRates.publish, { card: broken, expectedVersion: 0 })).rejects.toThrow(/invalid_rate_card/);
    expect(await superAdmin.mutation(api.rideRates.publish, { card, expectedVersion: 0 })).toBe(1);
    await expect(superAdmin.mutation(api.rideRates.publish, { card, expectedVersion: 0 })).rejects.toThrow(/rate_card_changed/);
    expect(await quoteFor(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" })).toMatchObject({ fare: 90_000, rateVersion: 1 });
  });
});
