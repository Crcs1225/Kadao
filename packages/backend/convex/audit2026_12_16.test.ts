import { PARTNER_FORMS } from "@kadao/core";
import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api } from "./_generated/api";
import { DAY_MS, localDate } from "./lib/time";

/** Bugs found in the 2026-12-16 review (docs/test-reports/2026-12-16-audit.md), one rule per test. */

const town = { tenantSlug: "bolinao" };
const today = () => localDate(Date.now());
const nextYear = () => localDate(Date.now() + 300 * DAY_MS);
const JPG = new Uint8Array([255, 216, 255, 224, 0, 0]).buffer;

async function apply(t: TestBackend, kind: "resort" | "restaurant", values: Record<string, string>) {
  const c = await signInAs(t, "tourist");
  await c.mutation(api.me.setPhone, { phone: "0917 555 0101" });
  const files = [];
  for (const f of PARTNER_FORMS[kind].files) files.push({ key: f.key, fileId: await c.action(api.media.upload, { purpose: "partner_paper", mime: "image/jpeg", bytes: JPG }) });
  return { c, id: await c.mutation(api.partners.apply, { kind, values, files, acceptTerms: true }) };
}
const cove = () => ({ name: "Free Cove", stayType: "transient", address: "Patar Road", description: "Two rooms by the sea.", permitExpiresOn: nextYear() });

describe("approving a business Kadao already lists for free", () => {
  it("gives the owner that listing instead of adding a second one", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const freeId = await t.run(async (ctx) => {
      const tenantId = (await ctx.db.query("tenants").first())!._id;
      return await ctx.db.insert("resorts", { tenantId, ownerId: null, name: "Free  cove", description: "", rating: 0, ratingCount: 0, permit: null, facebookUrl: "https://facebook.com/freecove" });
    });
    const { c, id } = await apply(t, "resort", cove());
    await admin.mutation(api.partners.decide, { applicationId: id, approve: true });
    const me = (await c.query(api.me.profile, {}))!;
    const same = await t.run(async (ctx) => (await ctx.db.query("resorts").collect()).filter((r) => /free\s+cove/i.test(r.name)));
    expect(same).toHaveLength(1);
    expect(same[0]).toMatchObject({ _id: freeId, ownerId: me._id, name: "Free Cove", facebookUrl: "https://facebook.com/freecove", permit: { status: "on_file" } });
  });

  it("refuses the name of a place another owner runs", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const taken = await t.run(async (ctx) => (await ctx.db.query("resorts").collect()).find((r) => r.ownerId !== null)!.name);
    const { id } = await apply(t, "resort", { ...cove(), name: taken });
    await expect(admin.mutation(api.partners.decide, { applicationId: id, approve: true })).rejects.toThrow(/listing_name_taken/);
  });
});

describe("a restaurant's checked permit", () => {
  const kainan = { name: "Audit Kainan", cuisine: "Filipino", address: "Poblacion", openingHours: "9 AM - 9 PM daily" };

  it("is on file after approval, so the restaurant is Verified and can open orders", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const { c, id } = await apply(t, "restaurant", { ...kainan, permitExpiresOn: nextYear() });
    await admin.mutation(api.partners.decide, { applicationId: id, approve: true });
    await c.mutation(api.me.switchRole, { role: "restaurant" });
    expect(await c.query(api.restaurantPermits.mine, {})).toMatchObject({ permit: { kind: "business_permit", expiresOn: nextYear() }, fileUrl: expect.any(String) });
  });

  it("can still be sent from an older app that does not ask for the date", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const { c, id } = await apply(t, "restaurant", kainan);
    await admin.mutation(api.partners.decide, { applicationId: id, approve: true });
    await c.mutation(api.me.switchRole, { role: "restaurant" });
    expect(await c.query(api.restaurantPermits.mine, {})).toMatchObject({ permit: null });
  });
});

describe("what tourists read", () => {
  it("a stay with an unpaid deposit waits for it on check-in day; it is not 'Checked in'", async () => {
    const t = await seededBackend();
    const c = await signInAs(t, "tourist");
    const me = (await c.query(api.me.profile, {}))!;
    const id = await t.run(async (ctx) => {
      const resort = (await ctx.db.query("resorts").collect()).find((r) => r.ownerId !== null)!;
      const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
      return await ctx.db.insert("resortBookings", {
        tenantId: resort.tenantId, resortId: resort._id, roomId: room._id, touristId: me._id, status: "confirmed", pickupBookingId: null,
        checkIn: today(), checkOut: localDate(Date.now() + DAY_MS),
        stayQuote: { nights: 1, stayTotal: 100_000, deposit: 30_000, bookingFee: 2_000, dueNow: 32_000, dueAtCheckIn: 70_000 },
      });
    });
    const row = (await c.query(api.myBookings.list, { type: "stay", today: today() })).rows.find((r) => r.key === `s:${id}`)!;
    expect(row).toMatchObject({ status: "Waiting for your deposit", phase: "upcoming", action: "Pay the deposit" });
    expect(row.detail).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("a saved route shows place names and opens that route", async () => {
    const t = await seededBackend();
    const c = await signInAs(t, "tourist");
    const [route] = await c.query(api.catalog.tours, town);
    await c.mutation(api.favorites.toggle, { kind: "tour", targetId: route!._id, favorite: true });
    const saved = JSON.stringify(await c.query(api.favorites.list, {}));
    expect(saved).toContain(route!.stopNames.join(" · "));
    expect(saved).toContain(`/dashboard/tours?tour=${route!._id}`);
  });

  it("only checked emergency numbers are shown; the admin's form has them all", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => { await ctx.db.patch("tenants", (await ctx.db.query("tenants").first())!._id, { emergencyNumbers: [{ label: "MDRRMO", number: "TO VERIFY", verified: false }] }); });
    expect(await t.query(api.catalog.emergencyNumbers, town)).toEqual([{ label: "National emergency", number: "911", verified: true }]);
    expect(await t.query(api.catalog.emergencyNumbers, { ...town, all: true })).toHaveLength(2);
  });

  it("routes stay visible before the town's settings are published, without a boat button that leads nowhere", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => { for (const s of await ctx.db.query("settingsVersions").collect()) await ctx.db.delete("settingsVersions", s._id); });
    const routes = await t.query(api.catalog.tours, town);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.every((r) => r.boat === null && r.stopNames.length > 0)).toBe(true);
  });

  it("a note in place of opening hours is not shown as opening hours", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => { const d = (await ctx.db.query("destinations").collect()).find((x) => x.slug === "patar")!; await ctx.db.patch("destinations", d._id, { openHours: "Confirm hours locally" }); });
    expect(await t.query(api.catalog.spot, { ...town, slug: "patar" })).toMatchObject({ openHours: "" });
  });
});
