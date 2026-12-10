import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";

describe("ops watch (R-04)", () => {
  afterEach(() => vi.useRealTimers());

  it("alerts the admins once about a ride without a driver and an unanswered SOS", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });
    const titles = async () => await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));

    // Fresh: nothing to tell yet.
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(0);

    // 20 minutes later: still no driver (nobody is online) and nobody acknowledged the SOS.
    vi.setSystemTime(Date.now() + 20 * 60_000);
    expect((await t.run((ctx) => ctx.db.get("bookings", bookingId)))!.status).toBe("offering");
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(2);
    expect(await titles()).toEqual(expect.arrayContaining(["No driver yet", "SOS not acknowledged"]));
    // Each alert goes out once.
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(0);
  });

  it("warns about a booked ride without a driver before it is cancelled, and says so when it is", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    // Nobody can drive: every driver is suspended.
    await t.run(async (ctx) => { for (const d of await ctx.db.query("drivers").collect()) await ctx.db.patch("drivers", d._id, { status: "suspended" }); });
    const ride = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
    const q = await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...ride });
    if (!q || "unavailable" in q) throw new Error("no quote");
    const pickupAt = Date.now() + 5 * 3_600_000;
    const bookingId = await tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const titles = async () => await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));

    vi.setSystemTime(pickupAt - 90 * 60_000);
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(0);
    // 55 minutes before pickup: still 25 minutes to find someone.
    vi.setSystemTime(pickupAt - 55 * 60_000);
    expect(await t.mutation(internal.opsWatch.check, {})).toBe(1);
    expect((await t.run((ctx) => ctx.db.get("bookings", bookingId)))!.status).toBe("offering");
    expect(await titles()).toContain("No driver yet");

    vi.setSystemTime(pickupAt - 29 * 60_000);
    await t.mutation(internal.bookings.expireUnassigned, { bookingId });
    expect((await t.run((ctx) => ctx.db.get("bookings", bookingId)))!.status).toBe("cancelled");
    expect(await titles()).toContain("Ride cancelled: no driver");
  });
});
