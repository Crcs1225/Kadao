import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { DISPUTE_CATEGORIES, REPORT_CATEGORIES } from "./safety";
import { privateMediaUrl } from "./lib/privateMedia";
import { addNotification } from "./lib/notifications";
import { requireInTown, requireNotAboutMe } from "./lib/town";
import { adminListPage, matches, reportStatus } from "./lib/adminPages";

/** Admin: safety reports, disputes and SOS (split from admin.ts, 2026-12-11). */
async function reportRow(ctx: QueryCtx, r: Doc<"reports">) {
  const [driver, reporter, booking] = await Promise.all([
    ctx.db.get("drivers", r.driverId), ctx.db.get("profiles", r.reporterId),
    r.bookingId ? ctx.db.get("bookings", r.bookingId) : null,
  ]);
  const driverProfile = driver ? await ctx.db.get("profiles", driver.profileId) : null;
  return {
    _id: r._id, _creationTime: r._creationTime, status: r.status, serious: r.serious, text: r.text,
    category: r.category, categoryLabel: REPORT_CATEGORIES[r.category as keyof typeof REPORT_CATEGORIES]?.label ?? r.category,
    reply: r.reply ?? null, resolvedAt: r.resolvedAt ?? null, confirmed: r.confirmed ?? false,
    driverId: r.driverId, driverName: driverProfile?.name ?? "", plate: driver?.plate ?? "", driverStatus: driver?.status ?? null,
    reporterFirstName: reporter?.name.split(" ")[0] ?? "Tourist", tripCode: booking?.tripCode ?? null,
    photoUrls: (await Promise.all(r.photoIds.map((id) => privateMediaUrl(ctx, id)))).filter((u): u is string => u !== null),
  };
}

export const reportPage = query({
  args: {
    paginationOpts: paginationOptsValidator, status: v.optional(reportStatus), search: v.optional(v.string()),
    kind: v.optional(v.union(v.literal("incident"), v.literal("dispute"))),
  },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const status = args.status;
    const reports = status
      ? ctx.db.query("reports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status))
      : ctx.db.query("reports").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId));
    return await adminListPage<"reports", Awaited<ReturnType<typeof reportRow>>>(reports.order("desc"), args.paginationOpts, {
      narrowed: Boolean(args.search?.trim() || args.kind),
      rows: (docs) => Promise.all(docs.map((r) => reportRow(ctx, r))),
      keep: (row) => (!args.kind || (args.kind === "dispute") === DISPUTE_CATEGORIES.includes(row.category))
        && matches(args.search, row.categoryLabel, row.driverName, row.plate, row.reporterFirstName, row.tripCode, row.text),
    });
  },
});

export const activeSos = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const rows = await ctx.db.query("sosEvents").withIndex("by_tenantId_and_acknowledgedAt", (q) =>
      q.eq("tenantId", me.tenantId).eq("acknowledgedAt", undefined)).order("desc").take(10);
    return Promise.all(rows.map((row) => sosRow(ctx, row)));
  },
});

async function sosRow(ctx: QueryCtx, row: Doc<"sosEvents">) {
  const person = await ctx.db.get("profiles", row.profileId);
  return {
    id: row._id, time: row._creationTime, pressedAt: row.pressedAt ?? null,
    bookingId: row.bookingId, name: person?.name ?? "Kadao user",
    phone: person?.phone ?? null, emergencyContact: person?.emergencyContact ?? null,
    lat: row.lat, lng: row.lng,
  };
}

export const activeSosPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const { tenantId } = await requirePermission(ctx, "dispute:resolve");
    const result = await ctx.db.query("sosEvents")
      .withIndex("by_tenantId_and_acknowledgedAt", (q) => q.eq("tenantId", tenantId).eq("acknowledgedAt", undefined))
      .order("desc").paginate(paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((row) => sosRow(ctx, row))) };
  },
});

export const acknowledgeSos = mutation({
  args: { id: v.id("sosEvents") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const event = await ctx.db.get("sosEvents", id);
    requireInTown(event, me, "report_not_found");
    if (event.acknowledgedAt === undefined) {
      await ctx.db.patch("sosEvents", id, { acknowledgedAt: Date.now() });
      await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "sos.acknowledge", entity: "sosEvents", entityId: id });
    }
    return null;
  },
});

export const hasUrgentReports = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const report = await ctx.db.query("reports").withIndex("by_tenantId_and_status_and_serious", (q) => q.eq("tenantId", me.tenantId).eq("status", "open").eq("serious", true)).first();
    if (report) return true;
    return (await ctx.db.query("sosEvents").withIndex("by_tenantId_and_acknowledgedAt", (q) =>
      q.eq("tenantId", me.tenantId).eq("acknowledgedAt", undefined)).first()) !== null;
  },
});

export const reportDetail = query({
  args: { reportId: v.id("reports") },
  handler: async (ctx, { reportId }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const report = await ctx.db.get("reports", reportId);
    return report?.tenantId === me.tenantId ? reportRow(ctx, report) : null;
  },
});

export const reports = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const out = [];
    for (const status of ["open", "resolved"] as const) {
      const docs = await ctx.db.query("reports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).order("desc").take(100);
      for (const r of docs) {
        out.push(await reportRow(ctx, r));
      }
    }
    return out;
  },
});

/** Close a report, optionally with a reply the tourist sees on the booking and in a notification. */
export const resolveReport = mutation({
  args: { reportId: v.id("reports"), reply: v.optional(v.string()), confirmed: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const r = await ctx.db.get("reports", args.reportId);
    requireInTown(r, me, "report_not_found");
    if (r.status === "resolved") return null;
    requireNotAboutMe(me, r.reporterId, (await ctx.db.get("drivers", r.driverId))?.profileId);
    const reply = args.reply?.trim() ?? "";
    if (reply.length > 1000) throw new ConvexError({ code: "report_too_long" });
    await ctx.db.patch("reports", r._id, { status: "resolved", resolvedAt: Date.now(), confirmed: args.confirmed ?? false, ...(reply ? { reply } : {}) });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "report.resolve", entity: "reports", entityId: r._id, detail: `${args.confirmed ? "confirmed" : "not confirmed"}${reply ? `: ${reply.slice(0, 300)}` : ""}` });
    const label = REPORT_CATEGORIES[r.category as keyof typeof REPORT_CATEGORIES]?.label ?? "Your report";
    await addNotification(ctx, {
      tenantId: r.tenantId, profileId: r.reporterId, title: "Your report was reviewed",
      body: reply ? `${label}: ${reply}` : `${label}: Kadao reviewed your report and closed it. Reply to support@kadao.app if you need more help.`,
      bookingId: r.bookingId,
    });
    return null;
  },
});
