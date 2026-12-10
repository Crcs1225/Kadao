import { ConvexError, v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requirePermission } from "./lib/auth";
import { driverPhotoUrl } from "./lib/driverPhoto";

const MAX_FAVORITES = 12;

/** How tourists see a driver's name: first name and last initial ("Ricardo D."). */
export function driverShortName(fullName: string) {
  const parts = fullName.trim().split(/\s+/);
  const last = parts.slice(1).at(-1);
  return last ? `${parts[0]} ${last.charAt(0)}.` : parts[0] ?? "";
}

async function present(ctx: QueryCtx, driver: Doc<"drivers">) {
  const profile = await ctx.db.get("profiles", driver.profileId);
  if (!profile || profile.suspended || profile.tenantId !== driver.tenantId) return null;
  return {
    id: driver._id, name: driverShortName(profile.name),
    vehicleDescription: driver.vehicleDescription, rating: driver.rating,
    demoPortrait: driver.demoPortrait ?? false, photoUrl: await driverPhotoUrl(ctx, driver),
  };
}

export const dashboard = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "booking:create");
    const candidates = await ctx.db.query("drivers").withIndex("by_tenantId_and_status_and_rating", (q) =>
      q.eq("tenantId", me.tenantId).eq("status", "approved").gt("rating", 0)).order("desc").take(30);
    const saved = await Promise.all((me.favoriteDriverIds ?? []).map((id) => ctx.db.get("drivers", id)));
    const [ranked, favorites] = await Promise.all([
      Promise.all(candidates.map((driver) => present(ctx, driver))),
      Promise.all(saved.map((driver) => driver?.tenantId === me.tenantId && driver.status === "approved" ? present(ctx, driver) : null)),
    ]);
    return {
      ranked: ranked.filter((driver) => driver !== null).slice(0, 12),
      favorites: favorites.filter((driver) => driver !== null),
      unavailable: (me.favoriteDriverIds ?? []).filter((_, index) => favorites[index] === null),
    };
  },
});

export const setFavorite = mutation({
  args: { driverId: v.id("drivers"), favorite: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { driverId, favorite }) => {
    const me = await requirePermission(ctx, "booking:create");
    const current = me.favoriteDriverIds ?? [];
    if (current.includes(driverId) === favorite) return null;
    if (favorite) {
      const driver = await ctx.db.get("drivers", driverId);
      const profile = driver?.tenantId === me.tenantId && driver.status === "approved" ? await ctx.db.get("profiles", driver.profileId) : null;
      if (!profile || profile.suspended || profile.tenantId !== me.tenantId) throw new ConvexError({ code: "favorite_driver_unavailable" });
      if (current.length >= MAX_FAVORITES) throw new ConvexError({ code: "driver_favorite_limit" });
    }
    await ctx.db.patch("profiles", me._id, { favoriteDriverIds: favorite ? [...current, driverId] : current.filter((id) => id !== driverId) });
    return null;
  },
});
