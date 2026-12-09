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
  // https://www.lakadpilipinas.com/2017/03/bolinao-travel-blog-guide-itinerary-budget.html
  patar: { lat: 16.301255, lng: 119.780459 },
  lighthouse: { lat: 16.307248, lng: 119.785545 },
  falls: { lat: 16.305901, lng: 119.860137 },
  "enchanted-cave": { lat: 16.343439, lng: 119.803611 },
  "st-james": { lat: 16.388625, lng: 119.893579 },
  // https://www.openstreetmap.org/way/169408293
  poblacion: { lat: 16.38857, lng: 119.89327 },
};

/** Places a ride can start or end. The town center (dispatch area) is listed once it exists. */
export async function ridePlaces(ctx: QueryCtx, tenantId: Id<"tenants">): Promise<RidePlace[]> {
  const [terminal, destinations, resorts, tenant, businesses] = await Promise.all([
    ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).first(),
    ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId)).take(100),
    ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(200),
    ctx.db.get("tenants", tenantId),
    ctx.db.query("rideCatalogPlaces").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(200),
  ]);
  const pointFor = (id: string) => tenant?.slug === "bolinao" && Object.hasOwn(bolinaoPoints, id) ? bolinaoPoints[id] : undefined;
  return [
    // Until the dispatch area exists (it is created on the first booking), list the town center by the name it will get.
    ...(terminal || tenant ? [{ id: terminalPlace, name: terminal?.name ?? `${tenant!.name} town center`, kind: "landmark" as const, location: terminal?.location ?? pointFor(terminalPlace) }] : []),
    // https://www.openstreetmap.org/way/149340918
    ...(tenant?.slug === "bolinao" ? [{ id: "landmark:public-market", name: "Bolinao Public Market", kind: "landmark" as const, location: { lat: 16.38831, lng: 119.89423 } }] : []),
    ...destinations.map((place) => ({ id: place.slug, name: place.name, kind: "landmark" as const, location: pointFor(place.slug) ?? { lat: place.lat, lng: place.lng } })),
    ...resorts.map((place) => ({ id: `resort:${place._id}`, name: place.name, kind: "resort" as const, location: place.location })),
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

