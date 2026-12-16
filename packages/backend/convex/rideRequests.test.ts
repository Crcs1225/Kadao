import { beforeEach, describe, expect, it } from "vitest";

import { manilaAt, seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";

/** Saved rides while no ride can be booked yet (decided 2026-12-16). */

const ride = (extra: Record<string, unknown> = {}) => ({ vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar", pickupAt: manilaAt(2, 9), ...extra });
const setDrivers = (t: TestBackend, status: "approved" | "suspended") => t.run(async (ctx) => {
  for (const d of await ctx.db.query("drivers").collect()) await ctx.db.patch("drivers", d._id, { status });
});
const rows = (t: TestBackend) => t.run((ctx) => ctx.db.query("rideRequests").collect());
const notices = (t: TestBackend) => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.rideRequest));

describe("ride requests", () => {
  let t: TestBackend;
  beforeEach(async () => {
    t = await seededBackend();
    await setDrivers(t, "suspended");
  });

  it("a vehicle is available only with an approved driver", async () => {
    expect(await t.query(api.rideRequests.available, { tenantSlug: "bolinao" })).toEqual([]);
    await setDrivers(t, "approved");
    expect(await t.query(api.rideRequests.available, { tenantSlug: "bolinao" })).toContain("tricycle");
  });

  it("is not available before operations settings are published", async () => {
    await setDrivers(t, "approved");
    await t.run(async (ctx) => { for (const s of await ctx.db.query("settingsVersions").collect()) await ctx.db.delete("settingsVersions", s._id); });
    expect(await t.query(api.rideRequests.available, { tenantSlug: "bolinao" })).toEqual([]);
  });

  it("saves the ride once, without a booking, up to three", async () => {
    const tourist = await signInAs(t, "tourist");
    const before = await t.run((ctx) => ctx.db.query("bookings").collect());
    const id = await tourist.mutation(api.rideRequests.save, ride());
    expect(await tourist.mutation(api.rideRequests.save, ride())).toBe(id);
    expect(await tourist.query(api.rideRequests.mine, {})).toMatchObject([{ id, from: "terminal", to: "patar", notified: false }]);
    expect(await t.run((ctx) => ctx.db.query("bookings").collect())).toHaveLength(before.length);
    await tourist.mutation(api.rideRequests.save, ride({ pickupAt: manilaAt(2, 10) }));
    await tourist.mutation(api.rideRequests.save, ride({ tripType: "half_day", to: undefined }));
    await expect(tourist.mutation(api.rideRequests.save, ride({ pickupAt: manilaAt(2, 11) }))).rejects.toThrow(/too_many_ride_requests/);
  });

  it("refuses wrong places and times, guests, and rides that can be booked now", async () => {
    const tourist = await signInAs(t, "tourist");
    await expect(t.mutation(api.rideRequests.save, ride())).rejects.toThrow();
    await expect(tourist.mutation(api.rideRequests.save, ride({ to: "nowhere" }))).rejects.toThrow(/ride_route_unavailable/);
    await expect(tourist.mutation(api.rideRequests.save, ride({ to: "terminal" }))).rejects.toThrow(/ride_route_unavailable/);
    await expect(tourist.mutation(api.rideRequests.save, ride({ pickupAt: Date.now() - 1000 }))).rejects.toThrow(/ride_too_soon/);
    await expect(tourist.mutation(api.rideRequests.save, ride({ pickupAt: manilaAt(200, 9) }))).rejects.toThrow(/advance_booking_unavailable/);
    await expect(tourist.mutation(api.rideRequests.save, ride({ tripType: "two_way" }))).rejects.toThrow(/invalid_return_time/);
    await setDrivers(t, "approved");
    await expect(tourist.mutation(api.rideRequests.save, ride())).rejects.toThrow(/ride_available_now/);
  });

  it("tells each person once when rides open, and says when the saved time has passed", async () => {
    const tourist = await signInAs(t, "tourist");
    const id = await tourist.mutation(api.rideRequests.save, ride());
    await tourist.mutation(api.rideRequests.save, ride({ pickupAt: manilaAt(2, 10) }));
    await t.mutation(internal.rideRequests.remind, {});
    expect(await notices(t)).toHaveLength(0);

    await t.run((ctx) => ctx.db.patch("rideRequests", id, { pickupAt: Date.now() - 1000 }));
    await setDrivers(t, "approved");
    await t.mutation(internal.rideRequests.remind, {});
    await t.mutation(internal.rideRequests.remind, {});
    const sent = await notices(t);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toMatch(/has passed/);
    expect((await rows(t)).every((r) => r.notifiedAt !== undefined)).toBe(true);
  });

  it("only its owner removes a saved ride; admins see counts and places", async () => {
    const tourist = await signInAs(t, "tourist");
    const id = await tourist.mutation(api.rideRequests.save, ride());
    const admin = await signInAs(t, "admin");
    expect(await admin.query(api.rideRequests.demand, {})).toMatchObject({ waiting: 1, places: [{ count: 1 }] });
    await expect(tourist.query(api.rideRequests.demand, {})).rejects.toThrow(/forbidden/);
    await t.run(async (ctx) => {
      const other = (await ctx.db.query("profiles").collect()).find((p) => p.username === "admin")!;
      await ctx.db.patch("rideRequests", id, { profileId: other._id });
    });
    await tourist.mutation(api.rideRequests.remove, { requestId: id });
    expect(await rows(t)).toHaveLength(1);
  });

  it("deletes saved rides 7 days after the reminder", async () => {
    const tourist = await signInAs(t, "tourist");
    const id = await tourist.mutation(api.rideRequests.save, ride());
    await t.mutation(internal.rideRequests.purgeOld, {});
    expect(await rows(t)).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch("rideRequests", id, { notifiedAt: Date.now() - 8 * 86_400_000 }));
    await t.mutation(internal.rideRequests.purgeOld, {});
    expect(await rows(t)).toHaveLength(0);
  });
});
