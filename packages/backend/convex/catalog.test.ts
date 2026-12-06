/// <reference types="vite/client" />
import { pesos } from "@kadao/core";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";

import { api, internal } from "./_generated/api";
import schema from "./schema";
import { seededBackend, signInAs } from "../test/helpers";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const base = { tenantSlug: "bolinao", onDate: "2026-12-01" };

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}

describe("seed + catalog", () => {
  it("lets only super admins pause a service and prevents new bookings until reopened", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const tourist = await signInAs(t, "tourist");
    const pause = { service: "rides", enabled: false } as const;
    await expect(admin.mutation(api.admin.setServiceAvailability, pause)).rejects.toThrow(/forbidden/);
    const profile = (await admin.query(api.me.profile, {}))!;
    await t.run((ctx) => ctx.db.patch("profiles", profile._id, { roles: ["admin", "super_admin"], activeRole: "super_admin" }));
    await admin.mutation(api.admin.setServiceAvailability, pause);
    expect((await t.query(api.catalog.launchStatus, { tenantSlug: base.tenantSlug })).services)
      .toMatchObject({ rides: false, stays: true, restaurants: true });
    const ride = { destinationSlug: "patar", pickup: "Poblacion TODA Terminal", pickupAt: null };
    await expect(tourist.mutation(api.bookings.createRide, ride)).rejects.toThrow(/service_coming_soon/);
    await admin.mutation(api.admin.setServiceAvailability, { ...pause, enabled: true });
    await expect(tourist.mutation(api.bookings.createRide, ride)).resolves.toBeTruthy();
  });
  it("returns an unavailable listing for malformed IDs and IDs from other tables", async () => {
    const t = await seeded();
    const [tenant, resort] = await t.run(async (ctx) => [
      (await ctx.db.query("tenants").first())!,
      (await ctx.db.query("resorts").first())!,
    ] as const);
    for (const resortId of [tenant._id, "invalid-resort-id"]) {
      expect(await t.query(api.resorts.get, { resortId, onDate: base.onDate })).toBeNull();
    }
    expect(await t.query(api.resorts.get, { resortId: resort._id, onDate: base.onDate })).toMatchObject({ _id: resort._id });
  });

  it("TC-D-01-03 seeds 15 drivers, 4 resorts, 3 tours (and 3 guides)", async () => {
    const t = convexTest(schema, modules);
    const result = await t.mutation(internal.seed.run, {});
    expect(result).toEqual({ seeded: true, drivers: 15, resorts: 4, tours: 3, guides: 3 });
    expect(await t.mutation(internal.seed.run, {})).toMatchObject({ seeded: false });
  });

  it("TC-D-03-01 quotes Patar Beach at ₱50 fare + ₱10 fee = ₱60 on the server", async () => {
    const t = await seeded();
    const q = await t.query(api.catalog.rideQuote, { ...base, destinationSlug: "patar" });
    expect(q).toMatchObject({ fare: pesos(50), bookingFee: pesos(10), total: pesos(60), split: { driver: pesos(55), platform: pesos(5) } });
  });

  it("rejects unknown destinations", async () => {
    const t = await seeded();
    await expect(t.query(api.catalog.rideQuote, { ...base, destinationSlug: "nowhere" })).rejects.toThrow();
  });

  it("ranks resorts verified first and only verified are bookable online", async () => {
    const t = await seeded();
    const resorts = await t.query(api.catalog.resorts, base);
    expect(resorts.map((r) => r.tier)).toEqual(["verified", "verified", "pending", "unverified"]);
    expect(resorts.filter((r) => r.canBookOnline)).toHaveLength(2);
  });
});
