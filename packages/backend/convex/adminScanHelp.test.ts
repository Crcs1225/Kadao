import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

/** Decided 2026-12-23: an admin starts a ride when the passenger's phone is off, and closes tours nobody scanned. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

afterEach(() => vi.useRealTimers());

const titlesOf = (t: TestBackend, username: string) => t.run(async (ctx) => {
  const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!;
  return (await ctx.db.query("notifications").collect()).filter((n) => n.profileId === p._id).map((n) => n.title);
});

async function acceptedRide(t: TestBackend) {
  await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique())!;
    for (const d of await ctx.db.query("drivers").collect()) {
      if (d.profileId === p._id) await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "tricycle" });
      else if (d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
    }
  });
  const driver = await signInAs(t, "driver01");
  const tourist = await signInAs(t, "tourist");
  await driver.mutation(api.dispatch.goOnline, {});
  const ride = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
  const q = await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...ride });
  if (!q || "unavailable" in q) throw new Error("no quote");
  const pickupAt = Date.now() + 5 * HOUR;
  const bookingId = await tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  const home = await driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) });
  await driver.mutation(api.dispatch.respond, { offerId: home.offer!.offerId, accept: true });
  return { driver, tourist, bookingId, pickupAt };
}

describe("a ride whose passenger's phone is off", () => {
  it("is started by an admin near pickup, and ending it without a scan does not count against the driver", async () => {
    const t = await seededBackend();
    const { driver, tourist, bookingId, pickupAt } = await acceptedRide(t);
    const admin = await signInAs(t, "admin");
    const start = { bookingId, note: "Spoke with both on the driver's phone" };

    // Hours before pickup it is nobody's current trip: not listed, not startable.
    expect(await admin.query(api.dispatch.waitingToStart, {})).toEqual([]);
    await expect(admin.mutation(api.dispatch.startTripByAdmin, start)).rejects.toThrow(/not_at_pickup_time/);

    vi.useFakeTimers({ now: pickupAt - 10 * 60_000, toFake: ["Date"] });
    expect(await admin.query(api.dispatch.waitingToStart, {})).toEqual([expect.objectContaining({ _id: bookingId })]);
    await expect(driver.mutation(api.dispatch.startTripByAdmin, start)).rejects.toThrow();
    await expect(tourist.query(api.dispatch.waitingToStart, {})).rejects.toThrow();
    await expect(admin.mutation(api.dispatch.startTripByAdmin, { ...start, note: " " })).rejects.toThrow(/invalid_decision_note/);
    await admin.mutation(api.dispatch.startTripByAdmin, start);
    await admin.mutation(api.dispatch.startTripByAdmin, start); // twice does nothing
    expect(await titlesOf(t, "tourist")).toContain("Trip started by Kadao");
    expect(await titlesOf(t, "driver01")).toContain("Trip started by Kadao");
    expect((await driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) })).trip).toMatchObject({ status: "in_progress", startedByAdmin: true });

    await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: "end", cashShown: 0, passengerLeft: true });
    const { ride, d } = await t.run(async (ctx) => {
      const b = (await ctx.db.get("bookings", bookingId as Id<"bookings">))!;
      return { ride: b, d: (await ctx.db.get("drivers", b.driverId!))! };
    });
    expect(ride.status).toBe("completed");
    expect(d.missedDropOffScans).toBeUndefined();
    expect(await titlesOf(t, "admin")).not.toContain("Ride ended without drop-off scan");
  });

  it("is not started by an admin who is the driver", async () => {
    const t = await seededBackend();
    const { bookingId, pickupAt } = await acceptedRide(t);
    const admin = await signInAs(t, "admin");
    vi.useFakeTimers({ now: pickupAt, toFake: ["Date"] });
    await t.run(async (ctx) => {
      const b = (await ctx.db.get("bookings", bookingId as Id<"bookings">))!;
      const me = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "admin")).unique())!;
      await ctx.db.patch("drivers", b.driverId!, { profileId: me._id });
    });
    await expect(admin.mutation(api.dispatch.startTripByAdmin, { bookingId, note: "Checked" })).rejects.toThrow(/own_payment/);
  });
});

/** A tour of today that was accepted, its fee held when `fee` is set. */
async function acceptedTour(t: TestBackend, fee?: number) {
  const date = localDate(Date.now());
  return await t.run(async (ctx) => {
    const by = async (username: string) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!;
    const [marc, person] = [await by("tourist"), await by("guide01")];
    const guide = (await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", person._id)).unique())!;
    const tourId = await ctx.db.insert("guideBookings", {
      tenantId: marc.tenantId, guideId: guide._id, touristId: marc._id, date, startTime: "09:00", groupSize: 2,
      request: { kind: "hourly", hours: 1, photoAddOn: false }, quote: { lines: [], total: 0 }, note: "", status: "accepted",
      ...(fee ? { fee, payBy: Date.now() + HOUR } : {}),
    });
    return { tourId, guideId: guide._id };
  });
}

describe("a guided tour nobody scanned", () => {
  const close = { note: "Asked both by phone" };

  it("is listed and alerted once the day passed, and completed by an admin, counted against the guide", async () => {
    vi.useFakeTimers({ now: new Date(`${localDate(Date.now() + DAY)}T07:00:00+08:00`).getTime(), toFake: ["Date"] });
    const t = await seededBackend();
    const { tourId, guideId } = await acceptedTour(t);
    const admin = await signInAs(t, "admin");
    const guide = await signInAs(t, "guide01");
    expect(await admin.query(api.checkIns.unscannedTourQueue, { today: localDate(Date.now()) })).toEqual([]);
    await expect(admin.mutation(api.checkIns.closeUnscannedTour, { guideBookingId: tourId, outcome: "happened", ...close })).rejects.toThrow(/not_an_unscanned_tour/);

    vi.setSystemTime(Date.now() + DAY);
    expect((await admin.query(api.checkIns.unscannedTourQueue, { today: localDate(Date.now()) })).map((r) => r._id)).toEqual([tourId]);
    await t.mutation(internal.opsWatch.check, {});
    await t.mutation(internal.opsWatch.check, {});
    expect((await titlesOf(t, "admin")).filter((n) => n === "Tour never scanned in")).toHaveLength(1);

    await expect(guide.mutation(api.checkIns.closeUnscannedTour, { guideBookingId: tourId, outcome: "happened", ...close })).rejects.toThrow();
    await admin.mutation(api.checkIns.closeUnscannedTour, { guideBookingId: tourId, outcome: "happened", ...close });
    const { b, g } = await t.run(async (ctx) => ({ b: (await ctx.db.get("guideBookings", tourId))!, g: (await ctx.db.get("guides", guideId))! }));
    expect(b.status).toBe("completed");
    expect(g.missedCheckInScans).toBe(1);
    expect(await admin.query(api.checkIns.unscannedTourQueue, { today: localDate(Date.now()) })).toEqual([]);
  });

  it("holds the paid fee until the admin decides: back when the guide did not come, kept when the tourist did not", async () => {
    vi.useFakeTimers({ now: new Date(`${localDate(Date.now() + DAY)}T07:00:00+08:00`).getTime(), toFake: ["Date"] });
    for (const [outcome, status, strikes] of [["guide_absent", "refunded", 1], ["tourist_absent", "released", 0]] as const) {
      const t = await seededBackend();
      const { tourId, guideId } = await acceptedTour(t, 5000);
      const tourist = await signInAs(t, "tourist");
      await tourist.mutation(api.guideFees.pay, { guideBookingId: tourId, method: "gcash", idempotencyKey: `pay-${outcome}-0001` });
      const charge = () => t.run(async (ctx) => (await ctx.db.get("gatewayCharges", (await ctx.db.get("guideBookings", tourId))!.chargeId!))!.status);
      vi.setSystemTime(Date.now() + 3 * DAY);
      await t.mutation(internal.guideFees.settle, { guideBookingId: tourId });
      expect(await charge()).toBe("held");
      const admin = await signInAs(t, "admin");
      await admin.mutation(api.checkIns.closeUnscannedTour, { guideBookingId: tourId, outcome, ...close });
      expect(await charge()).toBe(status);
      const { b, s } = await t.run(async (ctx) => ({
        b: (await ctx.db.get("guideBookings", tourId))!, s: (await ctx.db.query("partnerStrikes").collect()).filter((r) => r.booking === `guideBookings:${tourId}`),
      }));
      expect(b.status).toBe("cancelled");
      expect(s).toHaveLength(strikes);
      expect(guideId).toBeTruthy();
      vi.setSystemTime(Date.now() - 3 * DAY);
    }
  });
});
