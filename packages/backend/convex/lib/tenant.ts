import { fareTableInForce, OPS_DEFAULTS, type FareTableVersion, type LaunchService, type TenantConfig } from "@kadao/core";
import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { localDate } from "./time";
import { optionalProfile } from "./auth";

export const enabledServices = (tenant: Doc<"tenants"> | null): Record<LaunchService, boolean> =>
  tenant?.services ?? { rides: true, stays: true, restaurants: true, guides: true, tours: true };

export async function canBrowseService(ctx: QueryCtx, tenant: Doc<"tenants"> | null, service: LaunchService) {
  if (!tenant) return false;
  if (enabledServices(tenant)[service]) return true;
  const viewer = await optionalProfile(ctx);
  return viewer?.tenantId === tenant._id && (viewer.activeRole === "admin" || viewer.activeRole === "super_admin");
}

export async function requireOpenService(ctx: QueryCtx, tenantId: Id<"tenants">, service: LaunchService) {
  const tenant = await ctx.db.get("tenants", tenantId);
  if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
  if (!enabledServices(tenant)[service]) throw new ConvexError({ code: "service_coming_soon", service });
}

export async function tenantBySlug(ctx: QueryCtx, slug: string): Promise<Doc<"tenants">> {
  const tenant = await ctx.db
    .query("tenants")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  if (!tenant) throw new ConvexError({ code: "tenant_not_found", slug });
  return tenant;
}

export async function terminalSetup(ctx: QueryCtx, tenantId: Id<"tenants">) {
  const terminal = await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).first();
  if (!terminal) return { state: "missing_terminal" } as const;
  const queues = await Promise.all((["ride", "tour"] as const).map((rotation) =>
    ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) =>
      q.eq("terminalId", terminal._id).eq("rotation", rotation)).take(2)));
  if (queues.some((rows) => rows.length > 1 || rows.some((queue) => queue.tenantId !== tenantId))) {
    return { state: "invalid_queues" } as const;
  }
  if (queues.some((rows) => rows.length === 0)) return { state: "missing_queues" } as const;
  return { state: "ready", name: terminal.name } as const;
}

/** Latest approved settings version effective on `onDate` (tenant-local YYYY-MM-DD). */
export async function operationsVersionInForce(ctx: QueryCtx, tenantId: Id<"tenants">, onDate: string) {
  for await (const doc of ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenantId)).order("desc")) {
    if (doc.approvalRef !== null && doc.effectiveFrom <= onDate) return doc;
  }
  return null;
}

/** `version`: read this version as of `onDate` instead of the one in force. */
export async function settingsInForce(ctx: QueryCtx, tenant: Doc<"tenants">, onDate: string, version?: Doc<"settingsVersions">) {
  const doc = version ?? await operationsVersionInForce(ctx, tenant._id, onDate);
  if (!doc) throw new ConvexError({ code: "no_settings_in_force", onDate });
  const config = toConfig(tenant, doc);
  const schedule = await feeScheduleInForce(ctx, tenant._id, onDate);
  if (schedule) config.fees = { ...config.fees, ...stripUndefined(schedule.fees) };
  return { version: doc.version, config, feeVersion: schedule?.version ?? null };
}

/** Published fee schedule with the latest effective date on or before `onDate`. */
export async function feeScheduleInForce(ctx: QueryCtx, tenantId: Id<"tenants">, onDate: string) {
  return ctx.db.query("feeSchedules")
    .withIndex("by_tenantId_and_status_and_effectiveFrom_and_version", (q) =>
      q.eq("tenantId", tenantId).eq("status", "approved").lte("effectiveFrom", onDate))
    .order("desc").first();
}

/** The settings in force today for a tenant (operations rules: windows, limits, thresholds). */
export async function configToday(ctx: QueryCtx, tenantId: Id<"tenants">) {
  const tenant = await ctx.db.get("tenants", tenantId);
  if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
  return (await settingsInForce(ctx, tenant, localDate(Date.now()))).config;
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

/** Stored settings as a full config: settings added later fall back to their defaults. */
function toConfig(tenant: Doc<"tenants">, doc: Doc<"settingsVersions">): TenantConfig {
  const s = doc.settings;
  const fees = stripUndefined(s.fees);
  return {
    id: tenant.slug, name: tenant.name, timezone: tenant.timezone,
    queue: { ...OPS_DEFAULTS.queue, ...stripUndefined(s.queue) },
    // Before per-service fees, one booking fee applied to every service.
    fees: { restaurantOrderFee: fees.bookingFee, eventFee: fees.bookingFee, stayFee: fees.bookingFee, ...OPS_DEFAULTS.fees, ...fees },
    tours: s.tours,
    restaurants: { ...OPS_DEFAULTS.restaurants, ...stripUndefined(s.restaurants ?? {}) },
    stays: { ...OPS_DEFAULTS.stays, ...stripUndefined(s.stays ?? {}) },
    guides: { ...OPS_DEFAULTS.guides, ...stripUndefined(s.guides ?? {}) },
    partners: { ...OPS_DEFAULTS.partners, ...stripUndefined(s.partners ?? {}) },
    refunds: { ...OPS_DEFAULTS.refunds, ...stripUndefined(s.refunds ?? {}) },
  };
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
