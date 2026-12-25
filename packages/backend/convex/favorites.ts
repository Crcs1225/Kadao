import { ConvexError, v } from "convex/values";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { optionalProfile, requirePermission } from "./lib/auth";
import { driverPhotoUrl } from "./lib/driverPhoto";
import { enabledServices } from "./lib/tenant";
import { driverShortName } from "./touristDrivers";
import { shownToCustomers } from "./lib/openToCustomers";

/**
 * Favorites of every kind in one place: stays, restaurants, dishes, tours and guides (this table),
 * plus favorite drivers (kept on the profile, see touristDrivers.ts, because dispatch uses them).
 */

export const favoriteKind = v.union(v.literal("stay"), v.literal("restaurant"), v.literal("dish"), v.literal("tour"), v.literal("guide"));
type Kind = "stay" | "restaurant" | "dish" | "tour" | "guide";
const MAX_PER_KIND = 50;
const serviceForKind = { stay: "stays", restaurant: "restaurants", dish: "restaurants", tour: "tours", guide: "guides" } as const;

/** The favorited thing, if it still exists in the tourist's town and is public. */
async function favoriteTarget(ctx: QueryCtx, tenantId: Id<"tenants">, kind: Kind, id: string) {
  if (kind === "stay") {
    const r = await getSafe(ctx, "resorts", id);
    return r && r.tenantId === tenantId ? { title: r.name, subtitle: r.description, price: null as number | null, image: r.gallery?.[0] ? await ctx.storage.getUrl(r.gallery[0]) : null as string | null, href: `/dashboard/stays/${r._id}` } : null;
  }
  if (kind === "restaurant") {
    const r = await getSafe(ctx, "restaurants", id);
    if (!r || r.tenantId !== tenantId || !(await shownToCustomers(ctx, { kind: "restaurant", doc: r }))) return null;
    return { title: r.name, subtitle: r.cuisine, price: null, image: await photoUrlFor(ctx, r.photoId, r.demoPhoto), href: `/dashboard/restaurants/${r._id}` };
  }
  if (kind === "dish") {
    const d = await getSafe(ctx, "menuItems", id);
    const r = d ? await ctx.db.get("restaurants", d.restaurantId) : null;
    if (!d || !r || d.tenantId !== tenantId || !(await shownToCustomers(ctx, { kind: "restaurant", doc: r }))) return null;
    // The price stays in centavos; the app formats it.
    return { title: d.name, subtitle: `${r.name}${d.available ? "" : " · not available today"}`, price: d.price, image: await photoUrlFor(ctx, d.photoId, d.demoPhoto), href: `/dashboard/restaurants/${r._id}` };
  }
  if (kind === "tour") {
    const t = await getSafe(ctx, "tours", id);
    if (!t || t.tenantId !== tenantId) return null;
    const stops = await Promise.all(t.stops.map(async (slug) =>
      (await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId).eq("slug", slug)).unique())?.name ?? slug));
    return { title: t.name, subtitle: stops.join(" · "), price: null, image: null, href: `/dashboard/tours?tour=${t._id}` };
  }
  const g = await getSafe(ctx, "guides", id);
  if (!g || g.tenantId !== tenantId || !(await shownToCustomers(ctx, { kind: "guide", doc: g }))) return null;
  const p = await ctx.db.get("profiles", g.profileId);
  return { title: p?.name ?? "Local guide", subtitle: "Local guide", price: null, image: null, href: `/guides/${g._id}` };
}

type Tables = { resorts: "resorts"; restaurants: "restaurants"; menuItems: "menuItems"; tours: "tours"; guides: "guides" };
async function getSafe<T extends keyof Tables>(ctx: QueryCtx, table: T, id: string): Promise<Doc<T> | null> {
  const normalized = ctx.db.normalizeId(table, id);
  return normalized ? ((await ctx.db.get(table, normalized as never)) as Doc<T> | null) : null;
}

async function photoUrlFor(ctx: QueryCtx, id: Id<"_storage"> | undefined, demo: string | undefined) {
  if (id) return await ctx.storage.getUrl(id);
  return demo && /^\/restaurant-demo\/[a-z0-9-]+\.webp$/.test(demo) ? demo : null;
}

/** Which things of one kind the signed-in tourist saved (for the heart buttons). Empty when signed out. */
export const ids = query({
  args: { kind: favoriteKind },
  handler: async (ctx, { kind }) => {
    const me = await optionalProfile(ctx);
    if (!me || me.activeRole !== "tourist") return [];
    const rows = await ctx.db.query("favorites").withIndex("by_profileId_and_kind", (q) => q.eq("profileId", me._id).eq("kind", kind)).take(MAX_PER_KIND);
    return rows.map((r) => r.targetId);
  },
});

export const toggle = mutation({
  args: { kind: favoriteKind, targetId: v.string(), favorite: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { kind, targetId, favorite }) => {
    const me = await requirePermission(ctx, "booking:create");
    const existing = await ctx.db.query("favorites").withIndex("by_profileId_and_kind_and_targetId", (q) => q.eq("profileId", me._id).eq("kind", kind).eq("targetId", targetId)).unique();
    if (!favorite) {
      if (existing) await ctx.db.delete("favorites", existing._id);
      return null;
    }
    if (existing) return null;
    if (!(await favoriteTarget(ctx, me.tenantId, kind, targetId))) throw new ConvexError({ code: "favorite_unavailable" });
    const count = (await ctx.db.query("favorites").withIndex("by_profileId_and_kind", (q) => q.eq("profileId", me._id).eq("kind", kind)).take(MAX_PER_KIND)).length;
    if (count >= MAX_PER_KIND) throw new ConvexError({ code: "favorite_limit" });
    await ctx.db.insert("favorites", { tenantId: me.tenantId, profileId: me._id, kind, targetId });
    return null;
  },
});

/** Every favorite, newest first, with what to show and where it opens. Things no longer listed are skipped. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const rows = await ctx.db.query("favorites").withIndex("by_profileId_and_kind", (q) => q.eq("profileId", me._id)).take(MAX_PER_KIND * 5);
    const services = enabledServices(await ctx.db.get("tenants", me.tenantId));
    // Newest first across kinds (the index groups them by kind).
    rows.sort((a, b) => b._creationTime - a._creationTime);
    const items = [];
    for (const r of rows) {
      if (!services[serviceForKind[r.kind]]) continue;
      const t = await favoriteTarget(ctx, me.tenantId, r.kind, r.targetId);
      if (t) items.push({ kind: r.kind, targetId: r.targetId, ...t });
    }
    const drivers = [];
    for (const id of me.favoriteDriverIds ?? []) {
      const d = await ctx.db.get("drivers", id);
      const p = d && d.tenantId === me.tenantId && d.status === "approved" ? await ctx.db.get("profiles", d.profileId) : null;
      if (d && p && !p.suspended) {
        drivers.push({ driverId: d._id, name: driverShortName(p.name), vehicle: d.vehicleDescription, rating: d.rating, photoUrl: await driverPhotoUrl(ctx, d) });
      }
    }
    return { items, drivers };
  },
});
