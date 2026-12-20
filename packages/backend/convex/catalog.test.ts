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
  it("uses Bolinao’s default featured stays until staff edit the pinned list", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "superadmin");
    const tourist = await signInAs(t, "tourist");
    const [golden, gResort, carolina, treasures, other] = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").first())!;
      return await Promise.all(["DCD Golden Sands Resort", "Hotel G Beach Resort and Restobar", "Casa Carolina", "Treasures of Bolinao", "Another Stay"].map((name) =>
        ctx.db.insert("resorts", { tenantId: tenant._id, name, description: "", ownerId: null, permit: null, rating: 0, ratingCount: 0 })));
    });
    const featuredIds = async () => (await t.query(api.catalog.featuredStays, { tenantSlug: base.tenantSlug })).map((stay) => stay._id);
    expect(await featuredIds()).toEqual([carolina, golden, treasures, gResort]);
    await expect(tourist.mutation(api.adminPartners.setStayPinned, { resortId: other!, pinned: true })).rejects.toThrow(/forbidden/);
    await admin.mutation(api.adminPartners.setStayPinned, { resortId: other!, pinned: true });
    expect(await featuredIds()).toEqual([carolina, golden, treasures, gResort, other]);
    for (const resortId of (await featuredIds())) {
      await admin.mutation(api.adminPartners.setStayPinned, { resortId, pinned: false });
    }
    expect(await featuredIds()).toEqual([]);
  });

  it("gives the distance from town only for stays with a map pin, the same in the list and on the page", async () => {
    const t = await seeded();
    const [pinned, unpinned] = await t.run(async (ctx) => {
      const [a, b] = await ctx.db.query("resorts").take(2);
      await ctx.db.patch("resorts", a!._id, { location: { lat: 16.360715, lng: 119.843929 } });
      await ctx.db.patch("resorts", b!._id, { location: undefined });
      return [a!._id, b!._id];
    });
    const { page } = await t.query(api.catalog.resortDirectory, { ...base, paginationOpts: { cursor: null, numItems: 30 } });
    expect(page.find((r) => r._id === pinned)!.kmFromTown).toBe(8);
    expect(page.find((r) => r._id === unpinned)!.kmFromTown).toBeNull();
    const index = await t.query(api.catalog.resortDirectoryIndex, { ...base, paginationOpts: { cursor: null, numItems: 100 } });
    expect(index.page.find((r) => r._id === pinned)?.kmFromTown).toBe(8);
    expect(index.page.find((r) => r._id === unpinned)?.kmFromTown).toBeNull();
    const cards = await t.query(api.catalog.resortDirectoryCards, { ...base, resortIds: [unpinned, pinned] });
    expect(cards.map(({ _id, kmFromTown }) => [_id, kmFromTown])).toEqual([[unpinned, null], [pinned, 8]]);
    expect((await t.query(api.resorts.get, { resortId: pinned, onDate: base.onDate }))!.kmFromTown).toBe(8);
  });
  it("lets only super admins pause a service and prevents new bookings until reopened", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const tourist = await signInAs(t, "tourist");
    const pause = { service: "rides", enabled: false } as const;
    await expect(admin.mutation(api.admin.setServiceAvailability, pause)).rejects.toThrow(/forbidden/);
    const profile = (await admin.query(api.me.profile, {}))!;
    await t.run((ctx) => ctx.db.patch("profiles", profile._id, { roles: ["admin", "super_admin"], activeRole: "super_admin" }));
    const ride = { destinationSlug: "patar", pickup: "Poblacion TODA Terminal", pickupAt: null };
    const existing = await tourist.mutation(internal.bookings.createRide, ride);
    await admin.mutation(api.admin.setServiceAvailability, pause);
    expect((await t.query(api.catalog.launchStatus, { tenantSlug: base.tenantSlug })).services)
      .toMatchObject({ rides: false, stays: true, restaurants: true });
    await expect(tourist.mutation(internal.bookings.createRide, ride)).rejects.toThrow(/service_coming_soon/);
    await expect(tourist.mutation(api.bookings.payBookingFee, { bookingId: existing, method: "gcash" })).resolves.toMatchObject({ status: "paid" });
    await expect(tourist.mutation(api.bookings.cancel, { bookingId: existing })).resolves.toBeDefined();
    await admin.mutation(api.admin.setServiceAvailability, { ...pause, enabled: true });
    await expect(tourist.mutation(internal.bookings.createRide, ride)).resolves.toBeTruthy();
  });
  it("hides paused catalogs from old clients and blocks new requests across services", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const admin = await signInAs(t, "admin");
    const [resort, room, restaurant, guide, tour] = await t.run(async (ctx) => [
      (await ctx.db.query("resorts").first())!,
      (await ctx.db.query("rooms").first())!,
      (await ctx.db.query("restaurants").first())!,
      (await ctx.db.query("guides").first())!,
      (await ctx.db.query("tours").first())!,
    ] as const);
    await t.run(async (ctx) => {
      await ctx.db.patch("tenants", resort.tenantId, { services: { rides: false, stays: false, restaurants: false, guides: false, tours: false } });
    });
    const paginationOpts = { cursor: null, numItems: 10 };
    const { tenantSlug, onDate } = base;
    expect(await t.query(api.catalog.resortDirectory, { ...base, paginationOpts })).toMatchObject({ page: [], isDone: true });
    expect(await t.query(api.resorts.get, { resortId: resort._id, onDate })).toBeNull();
    expect(await t.query(api.restaurants.list, { tenantSlug, paginationOpts })).toMatchObject({ page: [], isDone: true });
    expect(await t.query(api.restaurants.get, { tenantSlug, restaurantId: restaurant._id })).toBeNull();
    expect(await t.query(api.guides.directory, { tenantSlug, paginationOpts })).toMatchObject({ page: [], isDone: true });
    expect(await t.query(api.guides.get, { guideId: guide._id, onDate })).toBeNull();
    expect(await t.query(api.catalog.tours, base)).toEqual([]);
    expect((await admin.query(api.catalog.resortDirectory, { ...base, paginationOpts })).page.length).toBeGreaterThan(0);

    await expect(tourist.mutation(api.resorts.request, { resortId: resort._id, roomId: room._id, checkIn: onDate, checkOut: "2026-12-02" })).rejects.toThrow(/service_coming_soon/);
    await expect(tourist.mutation(api.resorts.inquire, { resortId: resort._id, message: "Is there room?" })).rejects.toThrow(/service_coming_soon/);
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId: restaurant._id, date: onDate, time: "12:00", pax: 2, items: [], note: "" })).rejects.toThrow(/service_coming_soon/);
    await expect(tourist.mutation(api.restaurantEvents.request, { restaurantId: restaurant._id, date: onDate, time: "12:00", guests: 8, occasion: "Birthday", message: "" })).rejects.toThrow(/service_coming_soon/);
    await expect(tourist.mutation(api.guides.request, { guideId: guide._id, date: onDate, startTime: "09:00", groupSize: 2, request: { kind: "fullDay" }, note: "" })).rejects.toThrow(/service_coming_soon/);
    await expect(tourist.mutation(internal.tours.book, { tourId: tour._id, pickup: "Terminal", pickupAt: null })).rejects.toThrow(/service_coming_soon/);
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

  it("ranks resorts verified first; every tier with an owner is bookable online", async () => {
    const t = await seeded();
    const resorts = await t.query(api.catalog.resorts, base);
    expect(resorts.map((r) => r.tier)).toEqual(["verified", "verified", "pending", "unverified"]);
    expect(resorts.filter((r) => r.canBookOnline)).toHaveLength(4);
  });

  it("shows the dispatch coordinates for untouched legacy pins and respects an edited destination", async () => {
    const t = await seeded();
    const { tenantSlug } = base;
    const slug = "patar";
    const place = await t.query(api.catalog.spot, { tenantSlug, slug });
    const corrected = { lat: 16.301255, lng: 119.780459 };
    expect(place).toMatchObject(corrected);
    await t.run((ctx) => ctx.db.patch("destinations", place!._id, { lat: 16.3352, lng: 119.7957 }));
    expect(await t.query(api.catalog.spot, { tenantSlug, slug })).toMatchObject(corrected);
    expect((await t.query(api.catalog.ridePlacesForTenant, { tenantSlug })).find((row) => row.id === slug)?.location)
      .toEqual(corrected);

    const override = { lat: 16.32, lng: 119.79 };
    await t.run((ctx) => ctx.db.patch("destinations", place!._id, override));
    expect(await t.query(api.catalog.spot, { tenantSlug, slug })).toMatchObject(override);
    expect((await t.query(api.catalog.spots, { tenantSlug })).find((row) => row.slug === slug)).toMatchObject(override);
    expect((await t.query(api.catalog.ridePlacesForTenant, { tenantSlug })).find((row) => row.id === slug)?.location)
      .toEqual(override);
  });

  it("distinguishes a verified resort from a town ready to accept bookings", async () => {
    const t = await seeded();
    const args = { ...base, paginationOpts: { cursor: null, numItems: 10 } };
    const open = await t.query(api.catalog.resortDirectory, args);
    const eligible = open.page.find((resort) => resort.canBookOnline);
    expect(eligible).toMatchObject({ bookingsOpen: true });
    await t.run(async (ctx) => {
      for (const settings of await ctx.db.query("settingsVersions").collect()) {
        await ctx.db.patch("settingsVersions", settings._id, { approvalRef: null });
      }
    });
    const closed = await t.query(api.catalog.resortDirectory, args);
    expect(closed.page.find((resort) => resort._id === eligible?._id))
      .toMatchObject({ canBookOnline: true, bookingsOpen: false });
  });
});
