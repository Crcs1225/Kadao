import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** "Traffic we send" (G-07): small daily counters per business, guide or driver. */

export type TrafficKind = Doc<"trafficDays">["kind"];
export type TrafficCounts = Pick<Doc<"trafficDays">, "views" | "visitors" | "contacts" | "inquiries" | "booked" | "bookedValue" | "shares" | "bookings" | "bookingValue">;
const ZERO: TrafficCounts = { views: 0, visitors: 0, contacts: 0, inquiries: 0, booked: 0, bookedValue: 0, shares: 0, bookings: 0, bookingValue: 0 };
const MAX_SOURCES = 20;

async function dayRow(ctx: MutationCtx, at: { tenantId: Id<"tenants">; day: string; kind: TrafficKind; listingId: string }) {
  const row = await ctx.db.query("trafficDays").withIndex("by_listingId_and_day", (q) => q.eq("listingId", at.listingId).eq("day", at.day)).unique();
  if (row) return row;
  const id = await ctx.db.insert("trafficDays", { ...at, ...ZERO, sources: {} });
  return (await ctx.db.get("trafficDays", id))!;
}

/** Add to a day's counters (a negative number takes back, never below zero), and one page view to a source. */
export async function bumpTraffic(
  ctx: MutationCtx, at: { tenantId: Id<"tenants">; day: string; kind: TrafficKind; listingId: string },
  delta: Partial<TrafficCounts>, source?: string,
) {
  const row = await dayRow(ctx, at);
  const next: Partial<Doc<"trafficDays">> = {};
  // Record keys must be plain field names: no leading "$" or "_" (sources come from links people share).
  source = source?.replace(/^[^a-z0-9]+/, "").slice(0, 120) || undefined;
  for (const [key, n] of Object.entries(delta) as [keyof TrafficCounts, number][]) next[key] = Math.max(0, row[key] + n);
  if (source && (source in row.sources || Object.keys(row.sources).length < MAX_SOURCES)) {
    next.sources = { ...row.sources, [source]: (row.sources[source] ?? 0) + 1 };
  }
  await ctx.db.patch("trafficDays", row._id, next);
}

/** Set the night's count of bookings on Kadao (re-running it gives the same numbers). */
export async function setBookings(ctx: MutationCtx, at: { tenantId: Id<"tenants">; day: string; kind: TrafficKind; listingId: string }, bookings: number, bookingValue: number) {
  const row = await dayRow(ctx, at);
  if (row.bookings !== bookings || row.bookingValue !== bookingValue) await ctx.db.patch("trafficDays", row._id, { bookings, bookingValue });
}
