import { DEFAULT_RATE_CARD, oneWayFare, roadKm } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, rideSecret } from "../test/helpers";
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

const today = () => new Date(Date.now() + 8 * HOUR).toISOString().slice(0, 10);

/** Only this demo driver is approved, so who gets a booked ride's offer is known. */
async function soleDriver(t: Awaited<ReturnType<typeof seededBackend>>, username: string) {
  await t.run(async (ctx) => {
    const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique();
    for (const d of await ctx.db.query("drivers").collect()) {
      if (d.profileId === profile!._id) await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "tricycle" });
      else if (d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
    }
  });
  return await signInAs(t, username);
}

/** Only these demo drivers are approved (tricycles), oldest account first in fair order. */
async function onlyDrivers(t: Awaited<ReturnType<typeof seededBackend>>, usernames: string[]) {
  return await t.run(async (ctx) => {
    const ids: Record<string, Id<"drivers">> = {};
    for (const d of await ctx.db.query("drivers").collect()) {
      const profile = await ctx.db.get("profiles", d.profileId);
      if (profile?.username && usernames.includes(profile.username)) {
        await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "tricycle" });
        ids[profile.username] = d._id;
      } else if (d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
    }
    return ids;
  });
}

const openOfferFor = (t: Awaited<ReturnType<typeof seededBackend>>, bookingId: string) =>
  t.run(async (ctx) => (await ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId as Id<"bookings">)).collect()).find((o) => o.response === null) ?? null);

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
    const pickupAt = Date.parse(today() + "T23:50:00+08:00") + 24 * HOUR;
    await expect(tourist.mutation(api.bookings.createCharter, { ...ride, tripType: "two_way", pickupAt, expected })).rejects.toThrow(/ride_quote_changed|invalid_return_time/);

    const roundTrip = { ...ride, tripType: "two_way" as const };
    const roundTripQuote = await quoteFor(tourist, roundTrip);
    expect(roundTripQuote.returnGapMinutes).toBe(30);
    const returnAt = pickupAt + roundTripQuote.returnGapMinutes * 60_000;
    await expect(book(tourist, roundTrip, pickupAt, returnAt - 60_000)).rejects.toThrow(/invalid_return_time/);
    const { bookingId } = await book(tourist, roundTrip, pickupAt, returnAt);
    const booking = await tourist.query(api.bookings.get, { bookingId });
    expect(booking).toMatchObject({ status: "pending_payment", returnLeg: null, charter: { vehicle: "tricycle", tripType: "two_way", returnAt }, quote: { prepaid: true } });
  });

  it("is paid in full online, matched to a driver at once, and its driver is owed the whole share (no cash)", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const admin = await signInAs(t, "admin");
    await driver.mutation(api.dispatch.goOnline, {});
    const pickupAt = Date.now() + 5 * HOUR;
    const { bookingId, q } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, pickupAt);

    const paid = await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    expect(paid).toMatchObject({ status: "paid", charged: q.total });
    // Offered at once (days ahead too), with longer to answer than a ride at the terminal.
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "offering", dispatchScheduled: false });
    const home = await driver.query(api.dispatch.driverHome, { onDate: today() });
    expect(home.offer).toMatchObject({ bookingId, prepaid: true, feeShare: q.driverShare, charter: { tripType: "one_way" } });
    expect(Math.round((home.offer!.expiresAt - home.offer!.createdAt) / 1000)).toBe(15 * 60);
    await driver.mutation(api.dispatch.respond, { offerId: home.offer!.offerId, accept: true });
    // Accepted for later: the driver stays in line for other trips and sees it under booked rides.
    const after = await driver.query(api.dispatch.driverHome, { onDate: today() });
    expect(after).toMatchObject({ checkedIn: true, trip: null, upcoming: [{ bookingId }] });
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "accepted", charterCancel: { free: false } });

    // An hour before pickup it is due: the driver leaves the line and both are reminded.
    vi.useFakeTimers({ now: pickupAt - 55 * 60_000, toFake: ["Date"] });
    const driverId = (await t.run((ctx) => ctx.db.get("bookings", bookingId as Id<"bookings">)))!.driverId!;
    await t.mutation(internal.bookings.bookedCharterDue, { bookingId, driverId });
    const due = await driver.query(api.dispatch.driverHome, { onDate: today() });
    expect(due).toMatchObject({ checkedIn: false, trip: { bookingId }, upcoming: [] });
    const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
    await driver.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(driver, bookingId), tripCode, clientEventId: `${bookingId}:start` });
    // No cash changes hands: the amount the driver confirms is zero.
    await expect(driver.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(driver, bookingId), clientEventId: `${bookingId}:end`, cashShown: q.fare })).rejects.toThrow(/cash_amount_changed/);
    await driver.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(driver, bookingId), clientEventId: `${bookingId}:end`, cashShown: 0 });

    const row = (await admin.query(api.driverSettlements.payday, { onDate: today() })).drivers.find((r) => r.driverId === driverId)!;
    // The whole driver share (fare included) is owed by Kadao, paid on the Monday after this week.
    expect(row.upcoming).toBeGreaterThanOrEqual(q.driverShare);
    expect(await t.run(async (ctx) => (await ctx.db.get("bookings", bookingId as Id<"bookings">))!.finishedAt)).toEqual(expect.any(Number));
  });

  it("a driver is not offered a booked ride that clashes with one they already have", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const pickupAt = Date.now() + 26 * HOUR;
    const first = await book(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" }, pickupAt);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: first.bookingId, method: "gcash" });
    const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });

    // Two hours into the four-hour tour: no offer for that driver.
    const clash = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, pickupAt + 2 * HOUR);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: clash.bookingId, method: "gcash" });
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).offer).toBeNull();
    // The next day fits.
    const later = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, pickupAt + 24 * HOUR);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: later.bookingId, method: "gcash" });
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).offer).toMatchObject({ bookingId: later.bookingId });
  });

  it("passing or missing a booked-ride offer costs no place in line, and it is offered again later", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    await driver.mutation(api.dispatch.goOnline, {});
    const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, Date.now() + 30 * HOUR);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: false });
    const home = await driver.query(api.dispatch.driverHome, { onDate: today() });
    expect(home).toMatchObject({ checkedIn: true, skipsLeft: 3 });
    // Everyone (the one driver) passed every round: still looking, offered again two hours later.
    for (let i = 0; i < 3 && (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer; i++) {
      const again = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
      await t.mutation(internal.dispatch.expireOffer, { offerId: again.offerId as Id<"offers"> }).catch(() => undefined);
      await t.run((ctx) => ctx.db.patch("offers", again.offerId as Id<"offers">, { response: "expired" }));
    }
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).checkedIn).toBe(true);
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("offering");
    await t.mutation(internal.bookings.retryBookedCharter, { bookingId });
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).offer).toMatchObject({ bookingId });
  });

  it("the tourist cancels for free until 24 hours before pickup; later the driver and Kadao keep their part", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const admin = await signInAs(t, "admin");
    const accept = async (pickupAt: number) => {
      const { bookingId, q } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, pickupAt);
      await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
      const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
      await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
      return { bookingId, q };
    };

    const early = await accept(Date.now() + 48 * HOUR);
    expect((await tourist.query(api.bookings.get, { bookingId: early.bookingId })).charterCancel).toMatchObject({ free: true, kept: 0 });
    expect(await tourist.mutation(api.bookings.cancel, { bookingId: early.bookingId })).toMatchObject({ toMethod: early.q.total });

    const late = await accept(Date.now() + 5 * HOUR);
    const terms = (await tourist.query(api.bookings.get, { bookingId: late.bookingId })).charterCancel!;
    expect(terms).toMatchObject({ free: false, driverFee: Math.ceil(late.q.fare / 2), kadaoKeeps: late.q.bookingFee });
    expect(await tourist.mutation(api.bookings.cancel, { bookingId: late.bookingId })).toMatchObject({ toMethod: late.q.total - terms.kept });
    const driverId = (await t.run((ctx) => ctx.db.get("bookings", late.bookingId as Id<"bookings">)))!.driverId!;
    expect((await admin.query(api.driverSettlements.payday, { onDate: today() })).drivers.find((r) => r.driverId === driverId)).toMatchObject({ upcoming: terms.driverFee, upcomingTrips: 1 });
    // The previous web release still reads the older summary.
    expect((await admin.query(api.driverSettlements.overview, {})).find((r) => r.driverId === driverId)).toMatchObject({ owed: terms.driverFee, trips: 1 });
  });

  it("a driver giving back a booked ride long before pickup gets no strike; close to it they do", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const strikes = () => t.run(async (ctx) => (await ctx.db.query("tripEvents").collect()).filter((e) => e.type === "driver_cancelled").length);
    for (const [hours, expected] of [[48, 0], [5, 1]] as const) {
      const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, Date.now() + hours * HOUR);
      await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
      const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
      await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
      await driver.mutation(api.dispatch.cancelTrip, { bookingId });
      expect(await strikes()).toBe(expected);
      expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("offering");
      await t.run(async (ctx) => {
        for (const o of await ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId as Id<"bookings">)).collect()) await ctx.db.patch("offers", o._id, { response: "expired" });
      });
      await tourist.mutation(api.bookings.cancel, { bookingId });
    }
  });

  it("the tourist may ask for a driver they rode with before, who is asked first", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const ids = await onlyDrivers(t, ["driver01", "driver02"]);
    // Never rode with driver02: cannot ask for them.
    const input = { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" } as const;
    const q = await quoteFor(tourist, input);
    const args = { ...input, pickupAt: Date.now() + 30 * HOUR, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } };
    expect(await tourist.query(api.bookings.pastDrivers, { vehicle: "tricycle" })).toEqual([]);
    await expect(tourist.mutation(api.bookings.createCharter, { ...args, requestDriverId: ids.driver02 })).rejects.toThrow(/driver_not_requestable/);

    // A completed ride with driver02: now they can be asked for, and get the first offer.
    const past = await book(tourist, input);
    await t.run((ctx) => ctx.db.patch("bookings", past.bookingId as Id<"bookings">, { status: "completed", driverId: ids.driver02 }));
    expect(await tourist.query(api.bookings.pastDrivers, { vehicle: "tricycle" })).toMatchObject([{ driverId: ids.driver02 }]);
    expect(await tourist.query(api.bookings.pastDrivers, { vehicle: "car" })).toEqual([]);
    const bookingId = await tourist.mutation(api.bookings.createCharter, { ...args, requestDriverId: ids.driver02 });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    expect(await openOfferFor(t, bookingId)).toMatchObject({ driverId: ids.driver02 });
    // driver02 passes: fair order follows.
    const driver02 = await signInAs(t, "driver02");
    const offer = (await driver02.query(api.dispatch.driverHome, { onDate: today() })).offer!;
    await driver02.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: false });
    expect(await openOfferFor(t, bookingId)).toMatchObject({ driverId: ids.driver01 });
  });

  it("the tourist may ask once, free, for a different driver until 24 hours before pickup", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const ids = await onlyDrivers(t, ["driver01", "driver02"]);
    const strikes = () => t.run(async (ctx) => (await ctx.db.query("tripEvents").collect()).filter((e) => e.type === "driver_cancelled").length);
    const acceptBy = async (bookingId: string) => {
      const offer = (await openOfferFor(t, bookingId))!;
      const name = offer.driverId === ids.driver01 ? "driver01" : "driver02";
      const driver = await signInAs(t, name);
      await driver.mutation(api.dispatch.respond, { offerId: offer._id, accept: true });
      return offer.driverId;
    };

    const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, Date.now() + 48 * HOUR);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const first = await acceptBy(bookingId);
    expect((await tourist.query(api.bookings.get, { bookingId })).otherDriver).toMatchObject({ allowed: true, used: false });
    await tourist.mutation(api.bookings.askOtherDriver, { bookingId });
    expect(await strikes()).toBe(0);
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("offering");
    // The first driver is never asked again for this ride; the other one is.
    const next = (await openOfferFor(t, bookingId))!;
    expect(next.driverId).not.toBe(first);
    await acceptBy(bookingId);
    // Only once.
    expect((await tourist.query(api.bookings.get, { bookingId })).otherDriver).toMatchObject({ allowed: false, used: true });
    await expect(tourist.mutation(api.bookings.askOtherDriver, { bookingId })).rejects.toThrow(/cannot_change_driver/);

    // Within 24 hours of pickup it is not offered.
    const soon = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, Date.now() + 5 * HOUR);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: soon.bookingId, method: "gcash" });
    await acceptBy(soon.bookingId);
    expect((await tourist.query(api.bookings.get, { bookingId: soon.bookingId })).otherDriver).toMatchObject({ allowed: false });
    await expect(tourist.mutation(api.bookings.askOtherDriver, { bookingId: soon.bookingId })).rejects.toThrow(/cannot_change_driver/);
  });

  it("driver and tourist see each other's mobile only while the ride is on, and the tourist is told the driver arrived", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const pickupAt = Date.now() + 3 * HOUR;
    const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, pickupAt);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    // An offer shows no number.
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).offer).not.toHaveProperty("touristPhone", expect.any(String));
    const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
    expect((await tourist.query(api.bookings.get, { bookingId })).driver?.phone).toMatch(/^09/);
    // Not due yet (more than an hour before pickup): too early to say "arrived".
    await expect(driver.mutation(api.dispatch.markArrived, { bookingId })).rejects.toThrow(/cannot_mark_arrived/);

    vi.useFakeTimers({ now: pickupAt - 30 * 60_000, toFake: ["Date"] });
    const driverId = (await t.run((ctx) => ctx.db.get("bookings", bookingId as Id<"bookings">)))!.driverId!;
    await t.mutation(internal.bookings.bookedCharterDue, { bookingId, driverId });
    const home = await driver.query(api.dispatch.driverHome, { onDate: today() });
    expect(home.trip).toMatchObject({ bookingId, touristPhone: expect.stringMatching(/^09/), arrivedAt: null });
    await driver.mutation(api.dispatch.markArrived, { bookingId });
    await driver.mutation(api.dispatch.markArrived, { bookingId }); // saying it twice does nothing
    const notices = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notices.filter((n) => n.title === "Your driver has arrived")).toHaveLength(1);
    expect((await tourist.query(api.bookings.get, { bookingId })).arrivedAt).not.toBeNull();

    // Once the ride is over, the numbers are hidden again.
    await tourist.mutation(api.bookings.cancel, { bookingId });
    expect((await tourist.query(api.bookings.get, { bookingId })).driver?.phone ?? null).toBeNull();
  });

  it("a ride needs the tourist's mobile number", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await t.run(async (ctx) => {
      const p = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique();
      await ctx.db.patch("profiles", p!._id, { phone: null });
    });
    await expect(book(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" })).rejects.toThrow(/phone_required/);
    await expect(tourist.mutation(api.me.setPhone, { phone: "12345" })).rejects.toThrow(/invalid_details/);
    await tourist.mutation(api.me.setPhone, { phone: "0917 123 4567" });
    await book(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" });
  });

  it("a phone registered for alerts gets each notice; one without the app schedules nothing", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const scheduled = () => t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.includes("push")).length);
    const accept = async () => {
      const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" }, Date.now() + 30 * HOUR);
      await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
      const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
      await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
      return bookingId;
    };
    const first = await accept();
    expect(await scheduled()).toBe(0);
    await tourist.mutation(api.bookings.cancel, { bookingId: first });
    await expect(tourist.mutation(api.push.register, { token: "not-a-token", platform: "android" })).rejects.toThrow(/invalid_push_token/);
    await tourist.mutation(api.push.register, { token: "ExponentPushToken[abcdefghijklmnop]", platform: "android" });
    await accept();
    expect(await scheduled()).toBeGreaterThan(0);
  });

  it("a phone that signed out without signal still stops its alerts, but nobody else can stop them", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const other = await signInAs(t, "driver01");
    const token = "ExponentPushToken[abcdefghijklmnop]";
    const phones = () => t.run(async (ctx) => (await ctx.db.query("pushTokens").collect()).length);
    await tourist.mutation(api.push.register, { token, platform: "android" });
    await other.mutation(api.push.unregister, { token });
    expect(await phones()).toBe(1);
    await t.mutation(api.push.unregister, { token });
    expect(await phones()).toBe(0);
  });

  it("is offered only to drivers with the vehicle booked", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    await driver.mutation(api.dispatch.goOnline, {});
    // driver01 drives a motorbike today: a tricycle charter must not reach them.
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique();
      const row = await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", profile!._id)).unique();
      await ctx.db.patch("drivers", row!._id, { vehicle: "motorbike" });
    });
    const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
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

  it("extras: the driver asks, the tourist confirms the exact amount, and only then is it cash to collect", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    const { bookingId, q } = await book(tourist, { vehicle: "tricycle", tripType: "half_day", from: "terminal" });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
    const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
    const extras = { waitingMinutes: 0, overtimeMinutes: 70, extraKm: 3 };
    await expect(driver.mutation(api.charterExtras.propose, { bookingId, ...extras })).rejects.toThrow(/extras_not_allowed/);
    await driver.mutation(api.dispatch.startTrip, { bookingId, secret: await rideSecret(driver, bookingId), tripCode, clientEventId: `${bookingId}:start` });

    await expect(driver.mutation(api.charterExtras.propose, { bookingId, ...extras, waitingMinutes: 30 })).rejects.toThrow(/invalid_extras/);
    const { amount } = await driver.mutation(api.charterExtras.propose, { bookingId, ...extras });
    const rates = DEFAULT_RATE_CARD.vehicles.tricycle;
    expect(amount).toBe(2 * rates.overtimePerHour + 3 * rates.extraKm);
    // Proposed is not owed: ending now confirms no cash.
    expect((await driver.query(api.dispatch.driverHome, { onDate: today() })).trip).toMatchObject({ cashDue: 0, extras: { status: "proposed", amount } });
    const proposedAt = (await tourist.query(api.bookings.get, { bookingId })).extras!.proposedAt;
    await expect(tourist.mutation(api.charterExtras.respond, { bookingId, proposedAt: proposedAt + 1, accept: true })).rejects.toThrow(/extras_changed/);
    await expect(driver.mutation(api.charterExtras.respond, { bookingId, proposedAt, accept: true })).rejects.toThrow();
    await tourist.mutation(api.charterExtras.respond, { bookingId, proposedAt, accept: true });
    await expect(driver.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(driver, bookingId), clientEventId: `${bookingId}:end`, cashShown: 0 })).rejects.toThrow(/cash_amount_changed/);
    // The apps show this amount and send it back: they never add it up.
    const { cashDue } = (await driver.query(api.dispatch.driverHome, { onDate: today() })).trip!;
    expect(cashDue).toBe(amount);
    await driver.mutation(api.dispatch.endTrip, { bookingId, secret: await rideSecret(driver, bookingId), clientEventId: `${bookingId}:end`, cashShown: cashDue });
    expect(q.total).toBeGreaterThan(0);
  });

  it("the driver app starts and ends a ride only by scanning the passenger's QR; a passenger who left is recorded", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await soleDriver(t, "driver01");
    await driver.mutation(api.dispatch.goOnline, {});
    const pickupAt = Date.now() + 5 * HOUR;
    const { bookingId } = await book(tourist, { vehicle: "tricycle", tripType: "one_way", from: "terminal", to: "patar" }, pickupAt);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const home = await driver.query(api.dispatch.driverHome, { onDate: today() });
    await driver.mutation(api.dispatch.respond, { offerId: home.offer!.offerId, accept: true });
    vi.useFakeTimers({ now: pickupAt - 55 * 60_000, toFake: ["Date"] });
    const driverId = (await t.run((ctx) => ctx.db.get("bookings", bookingId as Id<"bookings">)))!.driverId!;
    await t.mutation(internal.bookings.bookedCharterDue, { bookingId, driverId });

    // The passenger's screen has the secret for its QR; the driver's trip list does not.
    const mine = await tourist.query(api.bookings.get, { bookingId });
    expect(mine.qrSecret).toMatch(/^[a-f0-9]{16}$/);
    const driverTrips = await driver.query(api.tripSync.mine, {});
    expect(JSON.stringify(driverTrips)).not.toContain(mine.qrSecret!);

    // Typing the code is not a scan.
    await expect(driver.mutation(api.dispatch.startTrip, { bookingId, tripCode: mine.tripCode, clientEventId: "typed" })).rejects.toThrow(/trip_scan_required/);
    await expect(driver.mutation(api.dispatch.startTrip, { bookingId, tripCode: mine.tripCode, secret: "0".repeat(16), clientEventId: "typed2" })).rejects.toThrow(/trip_scan_required/);
    await driver.mutation(api.dispatch.startTrip, { bookingId, tripCode: mine.tripCode, secret: mine.qrSecret!, clientEventId: "scan" });

    // Drop-off: without the scan the ride does not end, unless the driver says the passenger left.
    await expect(driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: "end1", cashShown: 0 })).rejects.toThrow(/drop_off_scan_required/);
    await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: "end2", cashShown: 0, passengerLeft: true });
    const { ride, d } = await t.run(async (ctx) => ({ ride: (await ctx.db.get("bookings", bookingId as Id<"bookings">))!, d: (await ctx.db.get("drivers", driverId))! }));
    expect(ride).toMatchObject({ status: "completed", endedWithoutScan: true });
    expect(d.missedDropOffScans).toBe(1);
    const alerts = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title === "Ride ended without drop-off scan"));
    expect(alerts.length).toBeGreaterThan(0);
  });
});
