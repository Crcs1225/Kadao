import { guideListable, restaurantListable } from "@kadao/core";
import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { canBrowseService, tenantBySlug } from "./lib/tenant";
import { localDate } from "./lib/time";

/**
 * What search engines and link previews see: the public facts of a listing (title, description,
 * photo, address, rating) and the list of listing pages for the sitemap. Read by the website's
 * server, which caches the answers for an hour, so crawlers never hit Convex directly.
 * Only what the public pages already show is returned (no owner or payout details).
 */

const SITEMAP_LIMIT = 200;

const kind = v.union(v.literal("resort"), v.literal("restaurant"), v.literal("guide"));

async function listedGuide(ctx: QueryCtx, g: Doc<"guides">, today: string) {
  if (!g.visible || !guideListable(g, today)) return null;
  const profile = await ctx.db.get("profiles", g.profileId);
  if (!profile || profile.tenantId !== g.tenantId || profile.suspended || !profile.roles.includes("guide")) return null;
  return profile;
}

const photo = (ctx: QueryCtx, id: Doc<"resorts">["profilePhotoId"]) => (id ? ctx.storage.getUrl(id) : Promise.resolve(null));

/** One listing's public facts, or null when it is not listed (hidden, unapproved, service closed). */
export const listing = query({
  args: { tenantSlug: v.string(), kind, id: v.string() },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (args.kind === "resort") {
      const id = ctx.db.normalizeId("resorts", args.id);
      const r = id ? await ctx.db.get("resorts", id) : null;
      if (!r || r.tenantId !== tenant._id || !(await canBrowseService(ctx, tenant, "stays"))) return null;
      const rooms = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", r._id)).take(50);
      const rates = rooms.map((room) => room.nightlyRate).filter((rate) => rate > 0);
      return {
        kind: "resort" as const, name: r.name, description: r.description, stayType: r.stayType ?? "resort",
        image: await photo(ctx, r.gallery?.[0] ?? r.profilePhotoId),
        address: null, phone: null, category: null,
        location: r.location ?? null,
        rating: r.ratingCount > 0 ? { value: r.rating, count: r.ratingCount } : null,
        priceFrom: rates.length ? Math.min(...rates) : null, priceTo: rates.length ? Math.max(...rates) : null,
      };
    }
    if (args.kind === "restaurant") {
      const id = ctx.db.normalizeId("restaurants", args.id);
      const r = id ? await ctx.db.get("restaurants", id) : null;
      if (!r || r.tenantId !== tenant._id || !restaurantListable(r) || !(await canBrowseService(ctx, tenant, "restaurants"))) return null;
      const demo = r.demoPhoto && /^\/restaurant-demo\/[a-z0-9-]+\.webp$/.test(r.demoPhoto) ? r.demoPhoto : null;
      return {
        kind: "restaurant" as const, name: r.name, description: r.description, stayType: null,
        image: r.photoId ? await ctx.storage.getUrl(r.photoId) : demo,
        address: r.address, phone: r.phone, category: r.cuisine,
        location: null, rating: null, priceFrom: null, priceTo: null,
      };
    }
    const id = ctx.db.normalizeId("guides", args.id);
    const g = id ? await ctx.db.get("guides", id) : null;
    if (!g || g.tenantId !== tenant._id || !(await canBrowseService(ctx, tenant, "guides"))) return null;
    const profile = await listedGuide(ctx, g, localDate(Date.now()));
    if (!profile) return null;
    return {
      kind: "guide" as const, name: profile.name, description: g.bio, stayType: null,
      image: null, address: null, phone: null, category: g.specialties.join(", ") || null,
      location: null,
      rating: g.ratingCount > 0 ? { value: g.rating, count: g.ratingCount } : null,
      priceFrom: g.rates.hourly > 0 ? g.rates.hourly : null, priceTo: null,
    };
  },
});

/** The listing pages a sitemap should name. Services that are closed to the public are left out. */
export const sitemap = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    const today = localDate(Date.now());
    const [stays, restaurants, guides] = await Promise.all([
      canBrowseService(ctx, tenant, "stays"),
      canBrowseService(ctx, tenant, "restaurants"),
      canBrowseService(ctx, tenant, "guides"),
    ]);
    const resortRows = stays
      ? await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).take(SITEMAP_LIMIT)
      : [];
    const restaurantRows = restaurants
      ? await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(SITEMAP_LIMIT)
      : [];
    const guideRows = guides
      ? await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(SITEMAP_LIMIT)
      : [];
    const listedGuides = await Promise.all(guideRows.map(async (g) => ((await listedGuide(ctx, g, today)) ? g._id : null)));
    return {
      resorts: resortRows.map((r) => r._id),
      restaurants: restaurantRows.filter(restaurantListable).map((r) => r._id),
      guides: listedGuides.filter((id) => id !== null),
    };
  },
});
