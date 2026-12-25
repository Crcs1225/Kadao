import { quoteRide, type FareTableVersion, type TenantConfig } from "@kadao/core";
import { v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const terminalPlace = "terminal";
export const routeEntries = v.array(v.object({ from: v.string(), to: v.string(), fare: v.number() }));

type RidePlace = { id: string; name: string; kind: Doc<"rideCatalogPlaces">["category"]; location?: { lat: number; lng: number } };

// Public Bolinao ride points established for the booking map.
const bolinaoPoints: Record<string, NonNullable<RidePlace["location"]>> = {
  // https://www.openstreetmap.org/node/3268411662
  terminal: { lat: 16.38886, lng: 119.89287 },
};

// The first Bolinao catalog seeded approximate coordinates. Preserve the already established
// dispatch pins only for those exact tuples, so an administrator's edits always take precedence.
const legacyBolinaoDestinations: Record<string, {
  original: [number, number]; corrected: [number, number];
}> = {
  patar: { original: [16.3352, 119.7957], corrected: [16.301255, 119.780459] },
  lighthouse: { original: [16.3339, 119.7836], corrected: [16.307248, 119.785545] },
  falls: { original: [16.3079, 119.8573], corrected: [16.305901, 119.860137] },
  "enchanted-cave": { original: [16.3432, 119.7905], corrected: [16.343439, 119.803611] },
  "st-james": { original: [16.3881, 119.8943], corrected: [16.388625, 119.893579] },
  poblacion: { original: [16.3885, 119.8936], corrected: [16.38857, 119.89327] },
};

export function destinationCoordinates(tenantSlug: string | undefined, { slug, lat, lng }: Pick<Doc<"destinations">, "slug" | "lat" | "lng">) {
  const pin = tenantSlug === "bolinao" && Object.hasOwn(legacyBolinaoDestinations, slug) ? legacyBolinaoDestinations[slug] : undefined;
  if (pin && lat === pin.original[0] && lng === pin.original[1]) return { lat: pin.corrected[0], lng: pin.corrected[1] };
  return { lat, lng };
}

/** The town center rides are priced from. Null in a town without a pinned dispatch area. */
export async function townCenter(ctx: QueryCtx, tenant: Doc<"tenants">) {
  const terminal = await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).first();
  return terminal?.location ?? (tenant.slug === "bolinao" ? bolinaoPoints[terminalPlace]! : null);
}

/** Of each kind. A place past this could not be chosen, and its price could not be worked out. */
const MAX_PLACES = 1000;

/** Places a ride can start or end. The town center (dispatch area) is listed once it exists. */
export async function ridePlaces(ctx: QueryCtx, tenantId: Id<"tenants">): Promise<RidePlace[]> {
  const [terminal, destinations, resorts, restaurants, tenant, businesses] = await Promise.all([
    ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).first(),
    ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId)).take(MAX_PLACES),
    ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(MAX_PLACES),
    ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenantId).eq("status", "approved")).take(MAX_PLACES),
    ctx.db.get("tenants", tenantId),
    ctx.db.query("rideCatalogPlaces").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(MAX_PLACES),
  ]);
  const pointFor = (id: string) => tenant?.slug === "bolinao" && Object.hasOwn(bolinaoPoints, id) ? bolinaoPoints[id] : undefined;
  return [
    // Until the dispatch area exists (it is created on the first booking), list the town center by the name it will get.
    ...(terminal || tenant ? [{ id: terminalPlace, name: terminal?.name ?? `${tenant!.name} town center`, kind: "landmark" as const, location: terminal?.location ?? pointFor(terminalPlace) }] : []),
    // https://www.openstreetmap.org/way/149340918
    ...(tenant?.slug === "bolinao" ? [{ id: "landmark:public-market", name: "Bolinao Public Market", kind: "landmark" as const, location: { lat: 16.38831, lng: 119.89423 } }] : []),
    ...destinations.map((place) => ({ id: place.slug, name: place.name, kind: "landmark" as const, location: destinationCoordinates(tenant?.slug, place) })),
    ...resorts.map((place) => ({ id: `resort:${place._id}`, name: place.name, kind: "resort" as const, location: place.location })),
    // Only listed restaurants whose owner or an admin set a pin: a ride's price needs a real point.
    ...restaurants.filter((place) => place.location).map((place) => ({ id: `restaurant:${place._id}`, name: place.name, kind: "restaurant" as const, location: place.location })),
    ...businesses.map((place) => ({
      id: `place:${place._id}`, name: place.name, kind: place.category, location: place.location,
    })),
  ];
}

export function oneWayQuote(
  table: FareTableVersion & { routes?: Doc<"fareTables">["routes"] },
  config: TenantConfig,
  from: string,
  to: string,
) {
  if (from === to) return null;
  const route = table.routes?.find((entry) => entry.from === from && entry.to === to);
  if (route) {
    return quoteRide({ ...table, entries: [{ destinationId: to, destinationName: "", fare: route.fare }] }, to, config);
  }
  if (from !== terminalPlace || !table.entries.some((entry) => entry.destinationId === to)) return null;
  return quoteRide(table, to, config);
}

/**
 * The way back of a two-way ride (`from` → `to` is the way there). An explicit reverse route wins;
 * otherwise the official fare of the way there applies, because a TODA fare zone is the same in both
 * directions (to confirm with TODA, Q1). The quote is for travelling `to` → `from`.
 */
export function returnQuote(
  table: FareTableVersion & { routes?: Doc<"fareTables">["routes"] },
  config: TenantConfig,
  from: string,
  to: string,
) {
  const reverse = oneWayQuote(table, config, to, from);
  if (reverse) return reverse;
  const there = oneWayQuote(table, config, from, to);
  if (!there) return null;
  return quoteRide({ ...table, entries: [{ destinationId: from, destinationName: "", fare: there.fare }] }, from, config);
}

