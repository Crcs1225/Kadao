import { describe, expect, it } from "vitest";

import { seededBackend } from "../test/helpers";
import { api } from "./_generated/api";

/** What search engines see: public facts of listed businesses only, and the sitemap's listing pages. */

const TENANT = "bolinao";

describe("search listings", () => {
  it("names every listed resort, restaurant and guide, and gives their public facts", async () => {
    const t = await seededBackend();
    const map = await t.query(api.seo.sitemap, { tenantSlug: TENANT });
    expect(map.resorts.length).toBeGreaterThan(0);
    expect(map.restaurants.length).toBeGreaterThan(0);
    expect(map.guides.length).toBeGreaterThan(0);
    const resort = await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "resort", id: map.resorts[0]! });
    expect(resort).toMatchObject({ kind: "resort" });
    expect(resort?.name).toBeTruthy();
    const restaurant = await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "restaurant", id: map.restaurants[0]! });
    expect(restaurant).toMatchObject({ kind: "restaurant" });
    expect(restaurant?.address).toBeTruthy();
    const guide = await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "guide", id: map.guides[0]! });
    expect(guide).toMatchObject({ kind: "guide" });
    expect(JSON.stringify([resort, restaurant, guide])).not.toMatch(/payout|accountNumber|permit/i);
  });

  it("leaves out unapproved, hidden and wrong-kind listings, and closed services", async () => {
    const t = await seededBackend();
    const map = await t.query(api.seo.sitemap, { tenantSlug: TENANT });
    const restaurantId = map.restaurants[0]!;
    const guideId = map.guides[0]!;
    // An id of another kind, or garbage, is simply not listed.
    expect(await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "resort", id: restaurantId })).toBeNull();
    expect(await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "guide", id: "nonsense" })).toBeNull();
    await t.run(async (ctx) => {
      await ctx.db.patch("restaurants", restaurantId, { status: "suspended" });
      await ctx.db.patch("guides", guideId, { visible: false });
    });
    expect(await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "restaurant", id: restaurantId })).toBeNull();
    expect(await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "guide", id: guideId })).toBeNull();
    const after = await t.query(api.seo.sitemap, { tenantSlug: TENANT });
    expect(after.restaurants).not.toContain(restaurantId);
    expect(after.guides).not.toContain(guideId);
    await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", TENANT)).unique())!;
      await ctx.db.patch("tenants", tenant._id, { services: { rides: true, stays: false, restaurants: true, guides: true, tours: true } });
    });
    expect((await t.query(api.seo.sitemap, { tenantSlug: TENANT })).resorts).toEqual([]);
    expect(await t.query(api.seo.listing, { tenantSlug: TENANT, kind: "resort", id: map.resorts[0]! })).toBeNull();
  });
});
