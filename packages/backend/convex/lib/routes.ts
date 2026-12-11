import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** A suggested route (a former tour package) as people read it: its name and its stops by place name. */
export async function routeView(ctx: QueryCtx, route: Doc<"tours">) {
  const spots = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", route.tenantId)).take(100);
  const nameOf = new Map(spots.map((s) => [s.slug, s.name]));
  return { name: route.name, stops: route.stops.map((slug) => nameOf.get(slug) ?? slug) };
}
