import { describe, expect, it } from "vitest";

import { seededBackend } from "../test/helpers";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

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

  it("saves a restaurant's pin, drops one outside the country, and pins a listing that had none", async () => {
    const t = await seededBackend();
    const run = (listings: (typeof restaurant & { lat?: number; lng?: number })[]) =>
      t.mutation(internal.freeListingImport.importFreeListings, { tenantSlug: "bolinao", listings });
    const pinOf = (name: string) => t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), name)).unique())?.location);

    await run([{ ...restaurant, name: "Pinned Grill", lat: 16.35, lng: 119.85 }]);
    expect(await pinOf("Pinned Grill")).toEqual({ lat: 16.35, lng: 119.85 });

    const far = await run([{ ...restaurant, lat: 40.7, lng: -74 }]);
    expect(far.dropped).toContain("Grill Import: map pin");
    expect(await pinOf("Grill Import")).toBeNull();

    const again = await run([{ ...restaurant, lat: 16.36, lng: 119.86 }, { ...restaurant, name: "Pinned Grill", lat: 1, lng: 1 }]);
    expect(again).toMatchObject({ created: [], pinned: ["Grill Import"], skipped: ["Pinned Grill"] });
    expect(await pinOf("Grill Import")).toEqual({ lat: 16.36, lng: 119.86 });
    expect(await pinOf("Pinned Grill")).toEqual({ lat: 16.35, lng: 119.85 });
  });

  it("never pins or changes the photo of a restaurant that has an owner", async () => {
    const t = await seededBackend();
    await t.mutation(internal.freeListingImport.importFreeListings, { tenantSlug: "bolinao", listings: [restaurant] });
    await t.run(async (ctx) => {
      const r = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Grill Import")).unique())!;
      const owner = (await ctx.db.query("profiles").first())!;
      await ctx.db.patch("restaurants", r._id, { ownerId: owner._id });
    });
    const again = await t.mutation(internal.freeListingImport.importFreeListings, { tenantSlug: "bolinao", listings: [{ ...restaurant, lat: 16.36, lng: 119.86 }] });
    expect(again).toMatchObject({ pinned: [], skipped: ["Grill Import"] });
    expect(await t.mutation(internal.freeListingImport.restaurantPhoto, { tenantSlug: "bolinao", name: "Grill Import" })).toEqual({ uploadUrl: null, saved: false });
  });

  it("saves one WebP photo per free listing", async () => {
    const t = await seededBackend();
    await t.mutation(internal.freeListingImport.importFreeListings, { tenantSlug: "bolinao", listings: [restaurant] });
    const photo = (photoId?: Id<"_storage">) => t.mutation(internal.freeListingImport.restaurantPhoto, { tenantSlug: "bolinao", name: "grill import", photoId });
    const store = (type: string) => t.run((ctx) => ctx.storage.store(new Blob(["x"], { type })));

    expect((await photo()).uploadUrl).toBeTruthy();
    await expect(photo(await store("text/html"))).rejects.toThrow(/WebP/);
    expect(await photo(await store("image/webp"))).toEqual({ uploadUrl: null, saved: true });
    expect(await photo()).toEqual({ uploadUrl: null, saved: false });
    await expect(photo(await store("image/webp"))).rejects.toThrow(/already has/);
  });
});
