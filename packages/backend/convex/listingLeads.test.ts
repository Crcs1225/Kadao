import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

/** Free-listing leads (decided 2026-12-13): views and contact taps on non-partner listings, by source. */

const TENANT = "bolinao";
const VISITOR = "a1b2c3d4e5f6a7b8c9d0";

async function freeResort(t: Awaited<ReturnType<typeof seededBackend>>) {
  return await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", TENANT)).unique())!;
    return await ctx.db.insert("resorts", {
      tenantId: tenant._id, ownerId: null, name: "Casa Free", description: "Beach huts", rating: 0, ratingCount: 0, permit: null,
      facebookUrl: "facebook.com/CasaFree", instagramUrl: "https://evil.example/x", contactPhone: "0917 123 4567",
    });
  });
}

describe("listing leads", () => {
  it("shows a free listing's own socials (bad links dropped) and none for partners", async () => {
    const t = await seededBackend();
    const id = await freeResort(t);
    const resort = await t.query(api.resorts.get, { resortId: id, onDate: "2026-12-20" });
    expect(resort?.contacts).toEqual({ facebook: "https://facebook.com/CasaFree", phone: "09171234567" });
    const map = await t.query(api.seo.sitemap, { tenantSlug: TENANT });
    const partner = await t.run(async (ctx) => {
      for (const rid of map.resorts) {
        const r = await ctx.db.get("resorts", rid as Id<"resorts">);
        if (r?.ownerId) return rid;
      }
      return null;
    });
    if (partner) expect((await t.query(api.resorts.get, { resortId: partner, onDate: "2026-12-20" }))?.contacts).toBeNull();
  });

  it("counts each visitor once per listing, event and day, with the source, and admins see it", async () => {
    const t = await seededBackend();
    const id = await freeResort(t);
    const base = { tenantSlug: TENANT, kind: "resort" as const, listingId: id, visitor: VISITOR, via: "web" as const };
    await t.mutation(api.listingLeads.track, { ...base, event: "view", source: "Facebook", medium: "social", campaign: "Dec Launch" });
    await t.mutation(api.listingLeads.track, { ...base, event: "view", source: "facebook", medium: "social" });
    // The same visitor later that day from another source still counts.
    await t.mutation(api.listingLeads.track, { ...base, event: "view" });
    await t.mutation(api.listingLeads.track, { ...base, event: "contact", channel: "facebook" });
    await t.mutation(api.listingLeads.track, { ...base, event: "contact", channel: "facebook" });
    await t.mutation(api.listingLeads.track, { ...base, event: "contact", channel: "phone" });
    // Not offered, not a visitor id, wrong shape: ignored.
    await t.mutation(api.listingLeads.track, { ...base, event: "contact", channel: "instagram" });
    await t.mutation(api.listingLeads.track, { ...base, visitor: "x", event: "view" });
    await t.mutation(api.listingLeads.track, { ...base, event: "view", channel: "phone" });
    await t.mutation(api.listingLeads.track, { ...base, listingId: "nonsense", event: "view" });
    await t.mutation(api.listingLeads.track, { ...base, tenantSlug: "nowhere", event: "view" });
    const rows = await t.run((ctx) => ctx.db.query("listingLeads").collect());
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.event === "view")).toMatchObject({ source: "facebook", medium: "social", campaign: "dec_launch" });

    const tourist = await signInAs(t, "tourist");
    await expect(tourist.query(api.listingLeads.summary, { days: 30 })).rejects.toThrow();
    const admin = await signInAs(t, "admin");
    const summary = await admin.query(api.listingLeads.summary, { days: 30 });
    expect(summary.totals).toEqual({ views: 2, contacts: 2 });
    expect(summary.listings[0]).toMatchObject({ id, name: "Casa Free", partner: false, views: 2, contacts: 2, visitors: 1, channels: { facebook: 1, phone: 1 } });
    const recent = await admin.query(api.listingLeads.recent, { paginationOpts: { numItems: 10, cursor: null } });
    expect(recent.page).toHaveLength(4);
    expect(recent.page[0]!.name).toBe("Casa Free");
  });

  it("caps what one visitor id can add in a day, and old leads are deleted", async () => {
    const t = await seededBackend();
    const id = await freeResort(t);
    for (let i = 0; i < 45; i++) {
      await t.mutation(api.listingLeads.track, { tenantSlug: TENANT, kind: "resort", listingId: id, visitor: VISITOR, via: "web", event: "view", source: `post${i}` });
    }
    expect(await t.run((ctx) => ctx.db.query("listingLeads").collect())).toHaveLength(40);
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("listingLeads").collect()) await ctx.db.patch("listingLeads", row._id, { at: Date.now() - 200 * 24 * 60 * 60 * 1000 });
    });
    await t.mutation(internal.listingLeads.purgeOld, {});
    expect(await t.run((ctx) => ctx.db.query("listingLeads").collect())).toHaveLength(0);
  });

  it("rejects bad social links in the Data page", async () => {
    const t = await seededBackend();
    const id = await freeResort(t);
    const admin = await signInAs(t, "superadmin");
    await expect(admin.mutation(api.data.update, { table: "resorts", id, values: { facebookUrl: "https://evil.example/page" } })).rejects.toThrow(/invalid/);
    await admin.mutation(api.data.update, { table: "resorts", id, values: { instagramUrl: "instagram.com/casafree" } });
    const restaurant = await admin.mutation(api.data.create, { table: "restaurants", values: {
      name: "Free Grill", description: "Grilled seafood by the beach", cuisine: "Filipino", address: "Poblacion, Bolinao", openingHours: "10am to 9pm", phone: "", facebookUrl: "https://m.me/freegrill",
    } });
    const row = await t.run((ctx) => ctx.db.get("restaurants", restaurant as Id<"restaurants">));
    expect(row).toMatchObject({ ownerId: null, status: "pending", acceptsPreorders: false, phone: null });
  });
});
