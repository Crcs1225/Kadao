import type { Doc } from "./_generated/dataModel";
import { paginationOptsValidator } from "convex/server";
import { quoteRide, rankResorts, verificationTier } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { query, type QueryCtx } from "./_generated/server";
import { oneWayQuote, returnQuote, ridePlaces } from "./lib/rideRoutes";
import { demoPaymentsEnabled } from "./lib/gateway";
import { localDate } from "./lib/time";
import { canBrowseService, enabledServices, fareTableFor, settingsInForce, tenantBySlug, terminalSetup } from "./lib/tenant";
import { rateCardFor } from "./rideRates";
import { serviceAvailability } from "./schema";

const tenantArgs = { tenantSlug: v.string(), onDate: v.string() };

/** Public launch status used by the catalog and production readiness check. */
export const launchStatus = query({
  args: { tenantSlug: v.string() },
  returns: v.object({ tenantReady: v.boolean(), settingsReady: v.boolean(), faresReady: v.boolean(), terminalReady: v.boolean(), demoPaymentsAvailable: v.boolean(), services: serviceAvailability }),
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await ctx.db.query("tenants").withIndex("by_slug", (q) => q.eq("slug", tenantSlug)).unique();
    const today = localDate(Date.now());
    const [settingsReady, faresReady, terminalReady] = tenant ? await Promise.all([
      settingsInForce(ctx, tenant, today).then(() => true, (error: unknown) => absentLaunchRecord(error, "no_settings_in_force")),
      // Private charters (2026-12-07): rides are priced from the rate card the Super Admin publishes.
      rateCardFor(ctx, tenant._id).then(({ version }) => version > 0),
      terminalSetup(ctx, tenant._id).then(({ state }) => state === "ready"),
    ]) : [false, false, false];
    return { tenantReady: tenant !== null, settingsReady, faresReady, terminalReady, demoPaymentsAvailable: demoPaymentsEnabled(), services: enabledServices(tenant) };
  },
});

function absentLaunchRecord(error: unknown, code: string): false {
  if (error instanceof ConvexError && typeof error.data === "object" && error.data !== null && "code" in error.data && error.data.code === code) return false;
  throw error;
}

/** Destinations with their TODA fare in force on `onDate`. Public: tourists browse before signing in. */
export const destinations = query({
  args: tenantArgs,
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides"))) return { fareTableVersion: 0, destinations: [], terminalName: null };
    const table = await fareTableFor(ctx, tenant._id, args.onDate);
    return {
      fareTableVersion: table.version,
      terminalName: (await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).first())?.name ?? null,
      destinations: table.entries.map((e) => ({ slug: e.destinationId, name: e.destinationName, fare: e.fare })),
    };
  },
});

/** Ride quote computed on the server from the fare table and settings in force. Clients never send amounts. */
export const rideQuote = query({
  args: { ...tenantArgs, destinationSlug: v.string(), advance: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides"))) throw new ConvexError({ code: "service_coming_soon", service: "rides" });
    const table = await fareTableFor(ctx, tenant._id, args.onDate);
    const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, args.onDate);
    if (!table.entries.some((e) => e.destinationId === args.destinationSlug)) {
      throw new ConvexError({ code: "unknown_destination", destinationSlug: args.destinationSlug });
    }
    const quote = quoteRide(table, args.destinationSlug, config, { advance: args.advance ?? false });
    return { ...quote, settingsVersion };
  },
});

export const ridePlacesForTenant = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, { tenantSlug }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides")) && !(await canBrowseService(ctx, tenant, "tours"))) return [];
    return await ridePlaces(ctx, tenant._id);
  },
});

export const oneWayRideQuote = query({
  args: { ...tenantArgs, from: v.string(), to: v.string() },
  handler: async (ctx, { tenantSlug, onDate, from, to }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides"))) return null;
    const table = await fareTableFor(ctx, tenant._id, onDate).catch((error: unknown) => {
      if (error instanceof ConvexError && error.data?.code === "no_fare_table_in_force") return null;
      throw error;
    });
    if (!table) return null;
    const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, onDate);
    const quote = oneWayQuote(table, config, from, to);
    return quote ? { ...quote, settingsVersion } : null;
  },
});

/** The way back of a two-way ride (`from` → `to` is the way there): see `returnQuote`. */
export const returnRideQuote = query({
  args: { ...tenantArgs, from: v.string(), to: v.string() },
  handler: async (ctx, { tenantSlug, onDate, from, to }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "rides"))) return null;
    const table = await fareTableFor(ctx, tenant._id, onDate).catch((error: unknown) => {
      if (error instanceof ConvexError && error.data?.code === "no_fare_table_in_force") return null;
      throw error;
    });
    if (!table) return null;
    const { version: settingsVersion, config } = await settingsInForce(ctx, tenant, onDate);
    const quote = returnQuote(table, config, from, to);
    return quote ? { ...quote, settingsVersion } : null;
  },
});

/** Spots for the Home carousel and Explorer map. */
export const spots = query({
  args: { tenantSlug: v.string(), featuredOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    const rows = await ctx.db
      .query("destinations")
      .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id))
      .take(100);
    return (args.featuredOnly ? rows.filter((r) => r.featured) : rows).sort((a, b) => b.rating - a.rating);
  },
});

export const spot = query({
  args: { tenantSlug: v.string(), slug: v.string() },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    const row = await ctx.db
      .query("destinations")
      .withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id).eq("slug", args.slug))
      .unique();
    if (!row) throw new ConvexError({ code: "spot_not_found", slug: args.slug });
    return row;
  },
});

/** Bundled offline in the app too; this keeps them editable by admin. */
export const emergencyNumbers = query({
  args: { tenantSlug: v.string() },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    return tenant.emergencyNumbers;
  },
});

/** D-07: tour packages with stop names, the online service fee and the overtime rule shown before booking. */
export const tours = query({
  args: { tenantSlug: v.string(), onDate: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "tours"))) return [];
    const onDate = args.onDate ?? new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const { config } = await settingsInForce(ctx, tenant, onDate);
    const spots = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenant._id)).take(100);
    const nameOf = new Map(spots.map((s) => [s.slug, s.name]));
    const rows = await ctx.db.query("tours").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).take(50);
    return rows.map((t) => ({
      ...t,
      // The cutoff is a tenant setting (admin-editable); the tour row keeps the seeded default.
      cutoffTime: config.tours.cutoffTime,
      stopNames: t.stops.map((slug) => nameOf.get(slug) ?? slug),
      serviceFee: config.fees.tourServiceFee,
      overtimePerHour: config.tours.overtimePerHour,
    }));
  },
});

/** Resorts ranked by verification tier, then rating. Only verified resorts can be booked online. */
export const resortDirectory = query({
  args: { ...tenantArgs, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { tenantSlug, onDate, paginationOpts }) => {
    const tenant = await tenantBySlug(ctx, tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "stays"))) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id))
      .paginate({ ...paginationOpts, numItems: Math.min(30, paginationOpts.numItems), maximumRowsRead: 60, maximumBytesRead: 512 * 1024 });
    const page = await Promise.all(result.page.map((resort) => presentResort(ctx, resort, onDate)));
    return { ...result, page };
  },
});

async function presentResort(ctx: QueryCtx, resort: Doc<"resorts">, onDate: string) {
  const tier = verificationTier(resort.permit, onDate);
  const owner = resort.ownerId ? await ctx.db.get("profiles", resort.ownerId) : null;
  return {
    _id: resort._id, name: resort.name, description: resort.description, rating: resort.rating, tier,
    canBookOnline: tier === "verified" && owner !== null && owner.tenantId === resort.tenantId && !owner.suspended && owner.roles.includes("resort"),
    stayType: resort.stayType ?? "resort", demoMedia: resort.demoMedia ?? null,
    cover: resort.gallery?.[0] ? await ctx.storage.getUrl(resort.gallery[0]) : null,
  };
}

export const resorts = query({
  args: tenantArgs,
  handler: async (ctx, args) => {
    const tenant = await tenantBySlug(ctx, args.tenantSlug);
    if (!(await canBrowseService(ctx, tenant, "stays"))) return [];
    const docs = await ctx.db
      .query("resorts")
      .withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id))
      .take(30);
    return rankResorts(await Promise.all(docs.map((resort) => presentResort(ctx, resort, args.onDate))));
  },
});
