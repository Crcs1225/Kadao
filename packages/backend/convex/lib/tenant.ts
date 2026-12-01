import { fareTableInForce, QUEUE_DEFAULTS, type FareTableVersion, type TenantConfig } from "@kadao/core";
import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export async function tenantBySlug(ctx: QueryCtx, slug: string): Promise<Doc<"tenants">> {
  const tenant = await ctx.db
    .query("tenants")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  if (!tenant) throw new ConvexError({ code: "tenant_not_found", slug });
  return tenant;
}

/** Latest approved settings version effective on `onDate` (tenant-local YYYY-MM-DD). */
export async function settingsInForce(ctx: QueryCtx, tenant: Doc<"tenants">, onDate: string) {
  // Newest first, stopping at the first match: drafts and future versions cannot push it out of reach.
  let doc: Doc<"settingsVersions"> | null = null;
  for await (const s of ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc")) {
    if (s.approvalRef !== null && s.effectiveFrom <= onDate) {
      doc = s;
      break;
    }
  }
  if (!doc) throw new ConvexError({ code: "no_settings_in_force", onDate });
  return { version: doc.version, config: toConfig(tenant, doc) };
}

/** The settings a booking was quoted with (versions are never edited). */
export async function settingsVersionOf(ctx: QueryCtx, tenant: Doc<"tenants">, version: number) {
  const doc = await ctx.db
    .query("settingsVersions")
    .withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id).eq("version", version))
    .unique();
  if (!doc) throw new ConvexError({ code: "settings_version_not_found", version });
  return toConfig(tenant, doc);
}

/** Stored settings as a full config: queue settings added later fall back to their defaults. */
function toConfig(tenant: Doc<"tenants">, doc: Doc<"settingsVersions">): TenantConfig {
  const { queue, ...rest } = doc.settings;
  return { id: tenant.slug, name: tenant.name, timezone: tenant.timezone, ...rest, queue: { ...QUEUE_DEFAULTS, ...stripUndefined(queue) } };
}

function stripUndefined<T extends object>(o: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };
}

/** Tour cutoff for a booking: the one in the settings it was quoted with (the admin can change it). */
export async function tourCutoffFor(ctx: QueryCtx, booking: Doc<"bookings">) {
  const tenant = await ctx.db.get("tenants", booking.tenantId);
  if (!tenant) return null;
  const config = await settingsVersionOf(ctx, tenant, booking.quote.settingsVersion).catch(() => null);
  return config?.tours.cutoffTime ?? null;
}

export async function fareTableFor(ctx: QueryCtx, tenantId: Id<"tenants">, onDate: string): Promise<FareTableVersion & { routes?: Doc<"fareTables">["routes"] }> {
  // Every approved version counts (an older version can have the later effective date); drafts are skipped.
  const docs: Doc<"fareTables">[] = [];
  for await (const d of ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenantId))) {
    if (d.lguApprovalRef !== null && d.effectiveFrom <= onDate) docs.push(d);
  }
  const table = fareTableInForce(
    docs.map((d) => ({
      version: d.version,
      tenantId,
      effectiveFrom: d.effectiveFrom,
      lguApprovalRef: d.lguApprovalRef,
      entries: d.entries.map((e) => ({ destinationId: e.destinationSlug, destinationName: e.destinationName, fare: e.fare })),
    })),
    onDate,
  );
  if (!table) throw new ConvexError({ code: "no_fare_table_in_force", onDate });
  return { ...table, routes: docs.find((doc) => doc.version === table.version)?.routes };
}
