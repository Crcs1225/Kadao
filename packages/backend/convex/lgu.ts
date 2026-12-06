import { paginationOptsValidator, type PaginationOptions } from "convex/server";
import { verificationTier } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { ridePlaces } from "./lib/rideRoutes";
import { fareTableFor, settingsInForce } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";
import { REPORT_CATEGORIES } from "./safety";

/** Pilot metrics from raw rows. Kept pure so the math is tested directly (TC-D-11-01). */
export function pilotMetrics(
  offers: Pick<Doc<"offers">, "response">[],
  bookings: Pick<Doc<"bookings">, "status">[],
  reviews: Pick<Doc<"reviews">, "rating">[],
) {
  const answered = offers.filter((o) => o.response !== null);
  // Accepts after the window are rejected by the server, so every "accepted" offer was in time.
  const accepted = answered.filter((o) => o.response === "accepted").length;
  const finished = bookings.filter((b) => b.status === "completed" || b.status === "cancelled" || b.status === "no_show");
  const completed = finished.filter((b) => b.status === "completed").length;
  const pct = (n: number, d: number) => (d === 0 ? null : Math.round((n / d) * 100));
  return {
    offersAnswered: answered.length,
    acceptedInWindowPct: pct(accepted, answered.length),
    bookingsFinished: finished.length,
    completionPct: pct(completed, finished.length),
    ratings: reviews.length,
    averageRating: reviews.length === 0 ? null : Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10,
  };
}

const LIMIT = 5000;
const offersOf = (ctx: QueryCtx, tenantId: Id<"tenants">) => ctx.db.query("offers").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).order("desc").take(LIMIT);
const reviewsOf = (ctx: QueryCtx, tenantId: Id<"tenants">) => ctx.db.query("reviews").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).order("desc").take(LIMIT);
const sosOf = (ctx: QueryCtx, tenantId: Id<"tenants">) => ctx.db.query("sosEvents").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId)).order("desc").take(LIMIT);

/** D-11: read-only LGU view. No tourist names or contact details. */
/** LGU: fare drafts and Kadao fee drafts waiting for approval, next to what is in force today. */
export const approvals = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "report:view_lgu");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) return { fares: [], fees: [], faresInForce: null, feesInForce: null };
    const today = localDate(Date.now());
    const drafts = await ctx.db.query("fareTables").withIndex("by_tenantId_and_approval_and_version", (q) => q.eq("tenantId", tenant._id).eq("lguApprovalRef", null)).order("desc").take(20);
    const faresInForce = await fareTableFor(ctx, tenant._id, today).catch(() => null);
    const pendingFees = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "pending")).take(5);
    const operations = await settingsInForce(ctx, tenant, today).catch((error: unknown) => {
      if (error instanceof ConvexError && error.data?.code === "no_settings_in_force") return null;
      throw error;
    });
    const feeKeys = ["bookingFee", "driverShareOfBookingFee", "tourServiceFee", "restaurantOrderFee", "eventFee", "stayFee"] as const;
    return {
      fares: drafts.filter((d) => d.lguApprovalRef === null).map((d) => ({ version: d.version, effectiveFrom: d.effectiveFrom, entries: d.entries, routes: d.routes ?? [], note: d.lguNote ?? null })),
      faresInForce: faresInForce ? { version: faresInForce.version, entries: faresInForce.entries.map((e) => ({ destinationSlug: e.destinationId, fare: e.fare })) } : null,
      fees: await Promise.all(pendingFees.map(async (s) => ({ version: s.version, effectiveFrom: s.effectiveFrom, fees: s.fees, reason: s.reason, proposedBy: (await ctx.db.get("profiles", s.proposedBy))?.name ?? "Kadao" }))),
      feesInForce: operations ? Object.fromEntries(feeKeys.map((k) => [k, operations.config.fees[k]])) as Record<(typeof feeKeys)[number], number> : null,
    };
  },
});

const pricingKind = v.union(v.literal("fare"), v.literal("fee"));
const pricingPage = (options: PaginationOptions): PaginationOptions => ({
  ...options, numItems: Math.min(25, Math.max(1, Math.floor(options.numItems) || 10)),
  maximumRowsRead: 50, maximumBytesRead: 1024 * 1024,
});

export const pricingFares = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const actor = await requirePermission(ctx, "report:view_lgu");
    const result = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc").paginate(pricingPage(paginationOpts));
    const names = new Map((await ridePlaces(ctx, actor.tenantId, { allowMissingTerminal: true })).map(({ id, name }) => [id, name]));
    return { ...result, page: result.page.map(({ version, revision, effectiveFrom, lguApprovalRef, entries, routes }) => ({
      version, revision: revision ?? 0, effectiveFrom, approvalRef: lguApprovalRef, entries,
      routes: (routes ?? []).map((route) => ({ ...route, fromName: names.get(route.from) ?? route.from, toName: names.get(route.to) ?? route.to })),
    })) };
  },
});

export const pricingRequests = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const actor = await requirePermission(ctx, "report:view_lgu");
    const result = await ctx.db.query("pricingChangeRequests").withIndex("by_tenantId", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc").paginate(pricingPage(paginationOpts));
    return { ...result, page: result.page.map(({ _id, _creationTime, kind, version, revision, note }) => ({ _id, _creationTime, kind, version, revision, note })) };
  },
});

export const requestPricingChange = mutation({
  args: { kind: pricingKind, version: v.number(), revision: v.optional(v.number()), note: v.string() },
  returns: v.null(),
  handler: async (ctx, { kind, version, revision, note }) => {
    const actor = await requirePermission(ctx, "report:view_lgu");
    if (actor.activeRole !== "lgu_viewer") throw new ConvexError({ code: "forbidden" });
    const text = note.trim();
    if (text.length < 3 || text.length > 500) throw new ConvexError({ code: "invalid_reason" });
    const table = kind === "fare" ? "fareTables" : "feeSchedules";
    const target = await ctx.db.query(table).withIndex("by_tenantId_and_version", (q) =>
      q.eq("tenantId", actor.tenantId).eq("version", version)).unique();
    if (!target) throw new ConvexError({ code: "pricing_version_missing" });
    if (kind === "fare" && (("revision" in target ? target.revision : undefined) ?? 0) !== revision) {
      throw new ConvexError({ code: "fare_draft_changed" });
    }
    const id = await ctx.db.insert("pricingChangeRequests", { tenantId: actor.tenantId, actorId: actor._id, kind, version, ...(kind === "fare" ? { revision } : {}), note: text });
    await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "pricing.request_change", entity: "pricingChangeRequests", entityId: id, detail: `${kind} v${version}` });
    return null;
  },
});

export const dashboard = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "report:view_lgu");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });

    const inForce = await fareTableFor(ctx, tenant._id, args.onDate).catch(() => null);
    const settings = await settingsInForce(ctx, tenant, args.onDate).catch(() => null);

    const resorts = (await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).take(500)).map((r) => ({
      name: r.name, rating: r.rating, tier: verificationTier(r.permit, args.onDate), permitExpiresOn: r.permit?.expiresOn ?? null,
    }));

    const reports = [];
    for (const status of ["open", "resolved"] as const) {
      const rows = await ctx.db.query("reports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", status)).order("desc").take(200);
      for (const r of rows) {
        const driver = await ctx.db.get("drivers", r.driverId);
        reports.push({
          _creationTime: r._creationTime, date: localDate(r._creationTime), status: r.status, serious: r.serious,
          category: REPORT_CATEGORIES[r.category as keyof typeof REPORT_CATEGORIES]?.label ?? r.category, plate: driver?.plate ?? "",
        });
      }
    }
    reports.sort((a, b) => b._creationTime - a._creationTime);
    const sos = await sosOf(ctx, tenant._id);

    // Bookings per day for the last 7 tenant-local days, by type. Unpaid bookings never reached drivers.
    const days = Array.from({ length: 7 }, (_, i) => localDate(Date.parse(`${args.onDate}T12:00:00+08:00`) - (6 - i) * DAY_MS));
    const perDay = new Map(days.map((d) => [d, { date: d, ride: 0, tour: 0 }]));
    const since = Date.parse(`${days[0]}T00:00:00+08:00`);
    for (const status of ["offering", "accepted", "in_progress", "completed", "cancelled", "no_show"] as const) {
      const recent = await ctx.db
        .query("bookings")
        .withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", status).gte("_creationTime", since))
        .take(LIMIT);
      for (const b of recent) {
        const row = perDay.get(localDate(b._creationTime));
        if (row) row[b.kind]++;
      }
    }

    // Completion rate over finished bookings, newest first per status.
    const finished = [];
    for (const status of ["completed", "cancelled", "no_show"] as const) {
      finished.push(...(await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", status)).order("desc").take(LIMIT)));
    }
    const metrics = pilotMetrics(await offersOf(ctx, tenant._id), finished, await reviewsOf(ctx, tenant._id));

    return {
      tenantName: tenant.name,
      fareTable: inForce ? { version: inForce.version, approvalRef: inForce.lguApprovalRef, effectiveFrom: inForce.effectiveFrom, entries: inForce.entries } : null,
      settings: settings ? {
        version: settings.version, bookingFee: settings.config.fees.bookingFee, driverShare: settings.config.fees.driverShareOfBookingFee, tourServiceFee: settings.config.fees.tourServiceFee,
        restaurantOrderFee: settings.config.fees.restaurantOrderFee, eventFee: settings.config.fees.eventFee, stayFee: settings.config.fees.stayFee,
      } : null,
      resorts: {
        verified: resorts.filter((r) => r.tier === "verified"),
        pending: resorts.filter((r) => r.tier === "pending"),
        unverified: resorts.filter((r) => r.tier === "unverified"),
      },
      incidents: {
        openReports: reports.filter((r) => r.status === "open").length,
        seriousReports: reports.filter((r) => r.serious).length,
        sosLast30Days: sos.filter((s) => s._creationTime >= Date.now() - 30 * DAY_MS).length,
        recent: reports.slice(0, 20),
      },
      bookingsPerDay: days.map((d) => perDay.get(d)!),
      metrics,
    };
  },
});
