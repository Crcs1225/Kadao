import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { requirePermission } from "./auth";

/** The restaurant an account runs, or null. The one place that says which: owners with several branches would start here. */
export async function restaurantOf(ctx: QueryCtx, ownerId: Id<"profiles">): Promise<Doc<"restaurants"> | null> {
  return await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId)).first();
}

/** The signed-in owner and their restaurant; null until they create the listing. For pages that open before that. */
export async function findOwnRestaurant(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "restaurant:manage_listing");
  return { me, restaurant: await restaurantOf(ctx, me._id) };
}

/** The signed-in owner and their restaurant, or no_restaurant_listing. */
export async function ownRestaurant(ctx: QueryCtx) {
  const { me, restaurant } = await findOwnRestaurant(ctx);
  if (!restaurant) throw new ConvexError({ code: "no_restaurant_listing" });
  return { me, restaurant };
}
