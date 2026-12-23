import { cleanContact, inServiceArea } from "@kadao/core";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { audit } from "./lib/audit";

/**
 * Bulk-add free listings (stays and restaurants with no owner yet) from a researched list, for example the
 * Pangasinan tourism directory. Run by staff from the command line only:
 *   npx convex run freeListingImport:importFreeListings '{"tenantSlug":"bolinao","listings":[...]}'
 * A listing whose name is already in the town (any case) is skipped, so running the same list twice adds nothing.
 * The one exception: a restaurant with no owner and no map pin yet gets the pin from the list.
 * Contacts go through the same checks as the admin data editor; a link or number that fails them is dropped.
 */
const MAX_PER_RUN = 100;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const listing = v.object({
  kind: v.union(v.literal("stay"), v.literal("restaurant")),
  name: v.string(),
  description: v.string(),
  stayType: v.optional(v.union(v.literal("resort"), v.literal("hotel"), v.literal("transient"))),
  cuisine: v.optional(v.string()),
  address: v.optional(v.string()),
  openingHours: v.optional(v.string()),
  lat: v.optional(v.number()),
  lng: v.optional(v.number()),
  facebookUrl: v.optional(v.string()),
  instagramUrl: v.optional(v.string()),
  websiteUrl: v.optional(v.string()),
  phone: v.optional(v.string()),
  businessEmail: v.optional(v.string()),
});

const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const text = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max);

export const importFreeListings = internalMutation({
  args: { tenantSlug: v.string(), listings: v.array(listing) },
  handler: async (ctx, { tenantSlug, listings }) => {
    if (listings.length > MAX_PER_RUN) throw new Error(`At most ${MAX_PER_RUN} listings per run`);
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", tenantSlug)).unique();
    if (!tenant) throw new Error(`No town with slug ${tenantSlug}`);

    const taken = new Set<string>();
    const unpinned = new Map<string, Doc<"restaurants">>();
    for await (const r of ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id))) taken.add(`stay:${key(r.name)}`);
    for await (const r of ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id))) {
      taken.add(`restaurant:${key(r.name)}`);
      if (r.ownerId === null && !r.location) unpinned.set(key(r.name), r);
    }

    const created: string[] = [];
    const skipped: string[] = [];
    const dropped: string[] = [];
    const pinned: string[] = [];
    for (const item of listings) {
      const name = text(item.name, 80);
      const location = item.lat !== undefined && item.lng !== undefined && inServiceArea(item.lat, item.lng)
        ? { lat: item.lat, lng: item.lng }
        : undefined;
      if (!location && (item.lat !== undefined || item.lng !== undefined)) dropped.push(`${name}: map pin`);
      const existing = item.kind === "restaurant" ? unpinned.get(key(name)) : undefined;
      if (existing && location) {
        unpinned.delete(key(name));
        await ctx.db.patch("restaurants", existing._id, { location });
        await audit(ctx, { tenantId: tenant._id, actorId: null, action: "free_listing.set_location", entity: "restaurants", entityId: existing._id, detail: `${location.lat}, ${location.lng}` });
        pinned.push(existing.name);
        continue;
      }
      if (!name || taken.has(`${item.kind}:${key(name)}`)) {
        skipped.push(name || "(no name)");
        continue;
      }
      taken.add(`${item.kind}:${key(name)}`);
      const contact = (channel: "facebook" | "instagram" | "website" | "phone", raw: string | undefined) => {
        if (!raw?.trim()) return undefined;
        const clean = cleanContact(channel, raw);
        if (!clean) dropped.push(`${name}: ${channel}`);
        return clean ?? undefined;
      };
      const email = item.businessEmail?.trim();
      const businessEmail = email && email.length <= 254 && EMAIL.test(email) ? email : undefined;
      if (email && !businessEmail) dropped.push(`${name}: email`);
      const socials = {
        facebookUrl: contact("facebook", item.facebookUrl),
        instagramUrl: contact("instagram", item.instagramUrl),
        websiteUrl: contact("website", item.websiteUrl),
        businessEmail,
      };
      const id = item.kind === "stay"
        ? await ctx.db.insert("resorts", {
          tenantId: tenant._id, ownerId: null, name, description: text(item.description, 600),
          stayType: item.stayType ?? "resort", rating: 0, ratingCount: 0, permit: null, location,
          contactPhone: contact("phone", item.phone), ...socials,
        })
        : await ctx.db.insert("restaurants", {
          tenantId: tenant._id, ownerId: null, name, description: text(item.description, 600),
          cuisine: text(item.cuisine, 60) || "Filipino", address: text(item.address, 160) || tenant.name,
          openingHours: text(item.openingHours, 120), phone: contact("phone", item.phone) ?? null,
          // Staff researched these: listed straight away. No owner, so no orders (they need a Verified owner).
          status: "approved", acceptsPreorders: false, location, ...socials,
        });
      await audit(ctx, { tenantId: tenant._id, actorId: null, action: "free_listing.import", entity: item.kind === "stay" ? "resorts" : "restaurants", entityId: id, detail: name });
      created.push(name);
    }
    return { created, skipped, dropped, pinned };
  },
});

const MAX_PHOTO_BYTES = 900_000;

/**
 * Give a restaurant free listing its photo, in two calls: without `photoId` it returns an upload link (or null when the
 * listing cannot take one), with it the uploaded WebP is saved. Staff command line only. A listing that has an owner or
 * a photo is never changed. Use only photos the restaurant agreed to.
 */
export const restaurantPhoto = internalMutation({
  args: { tenantSlug: v.string(), name: v.string(), photoId: v.optional(v.id("_storage")) },
  returns: v.object({ uploadUrl: v.union(v.string(), v.null()), saved: v.boolean() }),
  handler: async (ctx, { tenantSlug, name, photoId }) => {
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", tenantSlug)).unique();
    if (!tenant) throw new Error(`No town with slug ${tenantSlug}`);
    let found: Doc<"restaurants"> | null = null;
    for await (const r of ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id))) {
      if (key(r.name) === key(name)) found = r;
    }
    if (!found) throw new Error(`No restaurant called ${name}`);
    const open = found.ownerId === null && !found.photoId;
    if (!photoId) return { uploadUrl: open ? await ctx.storage.generateUploadUrl() : null, saved: false };
    if (!open) throw new Error(`${name} already has an owner or a photo`);
    const file = await ctx.db.system.get("_storage", photoId);
    if (!file || file.contentType !== "image/webp" || file.size > MAX_PHOTO_BYTES) throw new Error("Expected a WebP photo under 900 KB");
    await ctx.db.patch("restaurants", found._id, { photoId });
    await audit(ctx, { tenantId: tenant._id, actorId: null, action: "free_listing.photo", entity: "restaurants", entityId: found._id, detail: found.name });
    return { uploadUrl: null, saved: true };
  },
});
