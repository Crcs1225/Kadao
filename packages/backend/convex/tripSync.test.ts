import { tripCodeCheck } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, rideSecret } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

const MIN = 60_000;
const HOUR = 60 * MIN;
afterEach(() => vi.useRealTimers());

/** A booked, paid ride the only driver accepted; the clock is then 10 minutes before pickup. */
async function acceptedRide() {
  const t = await seededBackend();
  const driver = await signInAs(t, "driver01");
  await t.run(async (ctx) => {
    for (const d of await ctx.db.query("drivers").collect()) {
      const p = await ctx.db.get("profiles", d.profileId);
      await ctx.db.patch("drivers", d._id, p?.username === "driver01" ? { status: "approved", vehicle: "tricycle" } : { status: "pending" });
    }
  });
  const tourist = await signInAs(t, "tourist");
  await tourist.mutation(api.me.setPhone, { phone: "0917 555 0101" });
  const trip = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
  const q = await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...trip });
  if (!q || "unavailable" in q) throw new Error("no quote");
  const pickupAt = Date.now() + 3 * HOUR;
  const bookingId = await tourist.mutation(api.bookings.createCharter, { ...trip, pickupAt, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  const home = await driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) });
  await driver.mutation(api.dispatch.respond, { offerId: home.offer!.offerId, accept: true });
  const tripCode = (await t.run((ctx) => ctx.db.get("bookings", bookingId)))!.tripCode;
  const goTo = (ms: number) => vi.useFakeTimers({ now: ms, toFake: ["Date"] });
  return { t, driver, tourist, bookingId, tripCode, pickupAt, goTo };
}
type Ride = Awaited<ReturnType<typeof acceptedRide>>;
const start = async (r: Ride, at: number, tripCode = r.tripCode) => r.driver.mutation(api.tripSync.save, { step: { kind: "start", bookingId: r.bookingId, tripCode, secret: await rideSecret(r.driver, r.bookingId) }, at });
const end = async (r: Ride, at: number, cashShown = 0) => r.driver.mutation(api.tripSync.save, { step: { kind: "end", bookingId: r.bookingId, cashShown, secret: await rideSecret(r.driver, r.bookingId) }, at });
const booking = (r: Ride) => r.t.run(async (ctx) => (await ctx.db.get("bookings", r.bookingId))!);
const notices = (r: Ride, title: string) => r.t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title === title));

describe("what the phone keeps for a trip", () => {
  it("the passenger's has the code and the driver; the driver's can check a code but not read it", async () => {
    const r = await acceptedRide();
    const kept = (await r.tourist.query(api.tripSync.mine, {}))!;
    expect(kept).toMatchObject({ role: "tourist", trips: [{ bookingId: r.bookingId, tripCode: r.tripCode, codeCheck: null, pickupAt: r.pickupAt, status: "accepted" }] });
    expect(kept.trips[0]!.vehicle).toBeTruthy();
    const drivers = (await r.driver.query(api.tripSync.mine, {}))!;
    expect(drivers).toMatchObject({ role: "driver", trips: [{ bookingId: r.bookingId, tripCode: null, codeCheck: tripCodeCheck(r.bookingId, r.tripCode), who: "Marc", phone: "09175550101" }] });
    const home = await r.driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) });
    expect(JSON.stringify([drivers, home])).not.toContain(r.tripCode);
    expect(await r.t.query(api.tripSync.mine, {})).toBeNull();
  });
});

describe("TC-P1-09 steps taken without signal", () => {
  it("TC-P1-09-01/03 are saved at the time they happened, once, however often they are sent", async () => {
    const r = await acceptedRide();
    const startedAt = r.pickupAt + 5 * MIN;
    const endedAt = r.pickupAt + 50 * MIN;
    r.goTo(r.pickupAt + 3 * HOUR);
    for (let i = 0; i < 2; i++) expect(await start(r, startedAt)).toEqual({ ok: true });
    for (let i = 0; i < 2; i++) expect(await end(r, endedAt)).toEqual({ ok: true });
    // The start is sent again after the end (the phone restarted before it heard back).
    expect(await start(r, startedAt)).toEqual({ ok: true });
    expect(await booking(r)).toMatchObject({ status: "completed", finishedAt: endedAt });
    const events = await r.t.run(async (ctx) => (await ctx.db.query("tripEvents").collect()).filter((e) => e.bookingId === r.bookingId && e.type !== "driver_cancelled"));
    expect(events.map((e) => [e.type, e.occurredAt])).toEqual([["trip_started", startedAt], ["trip_ended", endedAt]]);
    expect(await notices(r, "Check a trip run without signal")).toHaveLength(0);
  });

  it("does not trust a wrong phone clock", async () => {
    const r = await acceptedRide();
    const now = r.pickupAt + HOUR;
    r.goTo(now);
    await start(r, now + 5 * 24 * HOUR);
    await end(r, 0);
    const b = await booking(r);
    expect(b).toMatchObject({ status: "completed", finishedAt: now });
  });

  it("TC-P1-09-02 a wrong code with signal is an ordinary mistake: counted, not reported", async () => {
    const r = await acceptedRide();
    r.goTo(r.pickupAt);
    expect(await start(r, r.pickupAt, "BLN-0000")).toEqual({ ok: false, error: { code: "wrong_trip_code" }, reported: false });
    expect(await booking(r)).toMatchObject({ status: "accepted", tripCodeFailures: 1 });
    expect(await start(r, r.pickupAt)).toEqual({ ok: true });
    expect(await end(r, r.pickupAt, 12_300)).toMatchObject({ ok: false, error: { code: "cash_amount_changed", amount: 0 }, reported: false });
    expect(await booking(r)).toMatchObject({ status: "in_progress" });
  });

  it("the ride was cancelled meanwhile: the server's state stays, and an admin and the driver are told", async () => {
    const r = await acceptedRide();
    r.goTo(r.pickupAt + 2 * HOUR);
    await r.t.run((ctx) => ctx.db.patch("bookings", r.bookingId, { status: "cancelled" }));
    expect(await start(r, r.pickupAt)).toMatchObject({ ok: false, error: { code: "cannot_start" }, reported: true });
    expect(await booking(r)).toMatchObject({ status: "cancelled" });
    const [told] = await notices(r, "Check a trip run without signal");
    expect(told!.body).toContain(r.tripCode);
    expect(await notices(r, "Kadao checks your trip")).toHaveLength(1);
  });

  it("only the ride's own driver can send them", async () => {
    const r = await acceptedRide();
    r.goTo(r.pickupAt);
    const step = { kind: "start" as const, bookingId: r.bookingId, tripCode: r.tripCode };
    expect(await r.tourist.mutation(api.tripSync.save, { step, at: r.pickupAt })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(r.t.mutation(api.tripSync.save, { step, at: r.pickupAt })).rejects.toThrow();
    expect(await booking(r)).toMatchObject({ status: "accepted" });
  });
});

describe("TC-P1-14-01 an SOS pressed without signal", () => {
  it("arrives once, with the time it was pressed", async () => {
    const r = await acceptedRide();
    const pressed = r.pickupAt + 10 * MIN;
    r.goTo(pressed + 25 * MIN);
    const sos = { bookingId: r.bookingId, lat: 16.3, lng: 119.8, at: pressed, clientEventId: "sos-12345678" };
    await r.tourist.mutation(api.safety.logSos, sos);
    vi.setSystemTime(pressed + 30 * MIN);
    await r.tourist.mutation(api.safety.logSos, sos);
    const rows = await r.t.run((ctx) => ctx.db.query("sosEvents").withIndex("by_clientEventId", (q) => q.eq("clientEventId", "sos-12345678")).collect());
    expect(rows).toMatchObject([{ pressedAt: pressed, located: true }]);
    expect((await notices(r, "SOS: call now"))[0]).toMatchObject({
      body: expect.stringContaining("where there was no signal"), staffQueue: "sos",
    });
    const admin = await signInAs(r.t, "admin");
    expect((await admin.query(api.adminReports.activeSos, {}))[0]).toMatchObject({ pressedAt: pressed });
    await r.t.run(async (ctx) => {
      const { _id, _creationTime, clientEventId, ...event } = rows[0]!;
      for (let index = 0; index < 10; index++) await ctx.db.insert("sosEvents", event);
    });
    const first = await admin.query(api.adminReports.activeSosPage, { paginationOpts: { cursor: null, numItems: 10 } });
    expect(first.page).toHaveLength(10);
    expect(first.isDone).toBe(false);
    const older = await admin.query(api.adminReports.activeSosPage, { paginationOpts: { cursor: first.continueCursor, numItems: 10 } });
    expect(older.page).toHaveLength(1);
    expect(older.isDone).toBe(true);
    await expect(r.tourist.query(api.adminReports.activeSosPage, { paginationOpts: { cursor: null, numItems: 10 } })).rejects.toThrow(/forbidden/);
  });
});
