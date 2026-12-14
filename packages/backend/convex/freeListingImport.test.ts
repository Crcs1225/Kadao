import { describe, expect, it } from "vitest";

import { seededBackend } from "../test/helpers";
import { internal } from "./_generated/api";

const stay = { kind: "stay" as const, name: "Casa Import", description: "Beach resort in Patar.", lat: 16.3, lng: 119.78, facebookUrl: "https://www.facebook.com/casaimport", phone: "0917 123 4567", businessEmail: "hello@casaimport.ph" };
const restaurant = { kind: "restaurant" as const, name: "Grill Import", description: "Seafood grill.", cuisine: "Seafood", address: "Brgy. Balingasay", instagramUrl: "https://www.instagram.com/grillimport/", websiteUrl: "not a url", businessEmail: "bad" };

describe("free-listing import", () => {
  it("adds ownerless stays and listed restaurants, keeps only valid contacts", async () => {
    const t = await seededBackend();
    const result = await t.mutation(internal.freeListingImport.importFreeListings, { tenantSlug: "bolinao", listings: [stay, restaurant] });
    expect(result.created).toEqual(["Casa Import", "Grill Import"]);
    expect([...result.dropped].sort()).toEqual(["Grill Import: email", "Grill Import: website"]);
    const [r, f] = await t.run(async (ctx) => [
      await ctx.db.query("resorts").filter((q) => q.eq(q.field("name"), "Casa Import")).unique(),
      await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Grill Import")).unique(),
    ] as const);
    expect(r).toMatchObject({ ownerId: null, contactPhone: "09171234567", facebookUrl: "https://www.facebook.com/casaimport", businessEmail: "hello@casaimport.ph", location: { lat: 16.3, lng: 119.78 } });
    expect(f).toMatchObject({ ownerId: null, status: "approved", acceptsPreorders: false, instagramUrl: "https://www.instagram.com/grillimport/" });
    expect(f?.websiteUrl).toBeUndefined();
    expect(f?.businessEmail).toBeUndefined();
  });

  it("skips names already in town, so a second run adds nothing", async () => {
    const t = await seededBackend();
    await t.mutation(internal.freeListingImport.importFreeListings, { tenantSlug: "bolinao", listings: [stay] });
    const again = await t.mutation(internal.freeListingImport.importFreeListings, { tenantSlug: "bolinao", listings: [{ ...stay, name: " casa  IMPORT " }, stay] });
    expect(again.created).toEqual([]);
    expect(again.skipped).toHaveLength(2);
  });
});
