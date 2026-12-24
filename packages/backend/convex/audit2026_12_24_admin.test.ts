import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { actionLabel } from "./lib/activityLabels";
import { localDate } from "./lib/time";

/** Super admin pages, checked 2026-12-24: every rule here failed before its fix. */

const PIN = { lat: 16.3801, lng: 119.8902 };

describe("ride places", () => {
  it("lists what was added, refuses the same name twice and takes a mistake off", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const tourist = await signInAs(t, "tourist");
    await admin.mutation(api.admin.addRideCatalogPlace, { name: "Rock View", category: "landmark", location: PIN });
    await expect(admin.mutation(api.admin.addRideCatalogPlace, { name: " rock  VIEW ", category: "hotel", location: PIN })).rejects.toThrow(/ride_place_exists/);
    const [place] = await admin.query(api.admin.rideCatalogPlaces, {});
    expect(place).toMatchObject({ name: "Rock View", category: "landmark", location: PIN });
    await expect(tourist.query(api.admin.rideCatalogPlaces, {})).rejects.toThrow(/forbidden/);
    await expect(tourist.mutation(api.admin.removeRideCatalogPlace, { placeId: place!._id })).rejects.toThrow(/forbidden/);
    await admin.mutation(api.admin.removeRideCatalogPlace, { placeId: place!._id });
    expect(await admin.query(api.admin.rideCatalogPlaces, {})).toEqual([]);
    expect((await tourist.query(api.catalog.ridePlacesForTenant, { tenantSlug: "bolinao" })).some((p) => p.name === "Rock View")).toBe(false);
  });

  it("needs a pin inside the Philippines, because a ride is priced from it", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.admin.addRideCatalogPlace, { name: "No pin", category: "hotel" })).rejects.toThrow(/invalid_ride_place/);
    // Latitude and longitude typed the wrong way round.
    await expect(admin.mutation(api.admin.addRideCatalogPlace, { name: "Swapped", category: "hotel", location: { lat: 119.89, lng: 16.38 } })).rejects.toThrow(/invalid_ride_place/);
    await expect(admin.mutation(api.admin.addRideCatalogPlace, { name: "Abroad", category: "hotel", location: { lat: 1, lng: 1 } })).rejects.toThrow(/invalid_ride_place/);
  });
});

describe("all records", () => {
  it("gives the names behind the ids on the page", async () => {
    const t = await seededBackend();
    const superAdmin = await signInAs(t, "superadmin");
    const { rows, names } = await superAdmin.query(api.data.browse, { table: "drivers", page: 0, pageSize: 25 });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(names[String(row.profileId)]).toMatch(/[a-z]/i);
  });
});

describe("system check", () => {
  it("says payments are ready once customers can pay to a Kadao QR", async () => {
    const t = await seededBackend();
    const superAdmin = await signInAs(t, "superadmin");
    const payments = async () => (await superAdmin.query(api.admin.platformHealth, { onDate: localDate(Date.now()) })).checks.find((c) => c.id === "payments");
    expect(await payments()).toMatchObject({ status: "setup" });
    await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").first())!;
      const qrId = await ctx.storage.store(new Blob(["qr"], { type: "image/png" }));
      await ctx.db.patch("tenants", tenant._id, { qrPayments: { gcash: { qrId, accountName: "Kadao", accountNumber: "0917 123 4567" } } });
    });
    expect(await payments()).toMatchObject({ status: "ready", detail: expect.stringContaining("GCash") });
  });

  it("shows dates as words, never 2026-12-24", async () => {
    const t = await seededBackend();
    const superAdmin = await signInAs(t, "superadmin");
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("settingsVersions").take(20)) await ctx.db.patch("settingsVersions", row._id, { effectiveFrom: "2099-01-05", approvalRef: "Later" });
    });
    const { checks } = await superAdmin.query(api.admin.platformHealth, { onDate: localDate(Date.now()) });
    expect(checks.find((c) => c.id === "settings")).toMatchObject({ detail: expect.stringContaining("Jan 5, 2099") });
    for (const c of checks) expect(c.detail).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

describe("activity log", () => {
  it("names every action in words", () => {
    expect(actionLabel("manual_payment.confirm")).toBe("QR payment confirmed");
    expect(actionLabel("ride_rates.publish")).toBe("Ride prices published");
    // An action nobody gave a name yet still reads as words.
    expect(actionLabel("some_thing.was_done")).toBe("Some thing: was done");
  });
});

describe("all records", () => {
  it("sends the admin to Users to change an account", async () => {
    const t = await seededBackend();
    const superAdmin = await signInAs(t, "superadmin");
    const tables = await superAdmin.query(api.data.tables, {});
    expect(tables.find((x) => x.name === "profiles")).toMatchObject({ manageAt: "/admin/users" });
  });
});
