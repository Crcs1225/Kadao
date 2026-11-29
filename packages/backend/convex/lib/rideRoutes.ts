import { quoteRide, type FareTableVersion, type TenantConfig } from "@kadao/core";
import { v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { terminalForTenant } from "./bookingRules";

export const terminalPlace = "terminal";
export const routeEntries = v.array(v.object({ from: v.string(), to: v.string(), fare: v.number() }));

type RidePlace = { id: string; name: string; kind: "landmark" | "resort"; location?: { lat: number; lng: number } };

export async function ridePlaces(ctx: QueryCtx, tenantId: Id<"tenants">): Promise<RidePlace[]> {
  const [terminal, destinations, resorts, tenant] = await Promise.all([
    terminalForTenant(ctx, tenantId),
    ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId)).take(100),
    ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).take(200),
    ctx.db.get("tenants", tenantId),
  ]);
  return [
    { id: terminalPlace, name: terminal.name, kind: "landmark" },
    // https://www.openstreetmap.org/way/149340918
    ...(tenant?.slug === "bolinao" ? [{ id: "landmark:public-market", name: "Bolinao Public Market", kind: "landmark" as const, location: { lat: 16.38831, lng: 119.89423 } }] : []),
    ...destinations.map((place) => ({ id: place.slug, name: place.name, kind: "landmark" as const })),
    ...resorts.map((place) => ({ id: `resort:${place._id}`, name: place.name, kind: "resort" as const, location: place.location })),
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

