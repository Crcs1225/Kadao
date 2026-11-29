import { verificationTier } from "@kadao/core";
import { ConvexError, v } from "convex/values";

import { env, mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { takeDriverOffDuty } from "./lib/dispatch";
import { fareTableFor, settingsInForce } from "./lib/tenant";
import { localDate } from "./lib/time";
import { REPORT_CATEGORIES } from "./safety";
import { seedDemo, wipeAll } from "./seed";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PESO = 100;

function cleanRef(ref: string) {
  const r = ref.trim();
  if (r.length === 0 || r.length > 80) throw new ConvexError({ code: "invalid_approval_ref" });
  return r;
}

function assertDate(d: string) {
  if (!DATE.test(d) || Number.isNaN(Date.parse(d))) throw new ConvexError({ code: "invalid_date" });
}

function assertRange(name: string, value: number, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) throw new ConvexError({ code: "invalid_setting", setting: name, min, max });
}

// ───────────────────────── settings (versioned) ─────────────────────────

/** All settings versions, newest first, with the one in force today. */
export const settings = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "queue_rules:edit");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const versions = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").take(50);
    const inForce = await settingsInForce(ctx, tenant, args.onDate).catch(() => null);
    return { inForceVersion: inForce?.version ?? null, versions: versions.map((s) => ({ version: s.version, effectiveFrom: s.effectiveFrom, approvalRef: s.approvalRef, settings: s.settings })) };
  },
});

/**
 * D-10: change settings by adding a new approved version. Versions are never edited, so every
 * booking keeps pointing at the settings it was quoted with.
 */
export const createSettingsVersion = mutation({
  args: {
    effectiveFrom: v.string(),
    approvalRef: v.string(),
    acceptWindowSeconds: v.number(),
    freeSkipsPerDay: v.number(),
    bookingFee: v.number(),
    driverShareOfBookingFee: v.number(),
    tourServiceFee: v.number(),
    depositPercent: v.number(),
    cutoffTime: v.string(),
    overtimePerHour: v.number(),
  },
  handler: async (ctx, a) => {
    const me = await requirePermission(ctx, "queue_rules:edit");
    assertDate(a.effectiveFrom);
    if (a.effectiveFrom < localDate(Date.now())) throw new ConvexError({ code: "effective_date_in_past" });
    assertRange("acceptWindowSeconds", a.acceptWindowSeconds, 10, 120);
    assertRange("freeSkipsPerDay", a.freeSkipsPerDay, 0, 10);
    assertRange("bookingFee", a.bookingFee, 0, 100 * PESO);
    assertRange("driverShareOfBookingFee", a.driverShareOfBookingFee, 0, a.bookingFee);
    assertRange("tourServiceFee", a.tourServiceFee, 0, 1000 * PESO);
    assertRange("depositPercent", a.depositPercent, 0, 100);
    assertRange("overtimePerHour", a.overtimePerHour, 0, 1000 * PESO);
    if (!TIME.test(a.cutoffTime)) throw new ConvexError({ code: "invalid_setting", setting: "cutoffTime" });
    const latest = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").first();
    const version = (latest?.version ?? 0) + 1;
    await ctx.db.insert("settingsVersions", {
      tenantId: me.tenantId,
      version,
      effectiveFrom: a.effectiveFrom,
      approvalRef: cleanRef(a.approvalRef),
      settings: {
        queue: { acceptWindowSeconds: a.acceptWindowSeconds, freeSkipsPerDay: a.freeSkipsPerDay },
        fees: { bookingFee: a.bookingFee, driverShareOfBookingFee: a.driverShareOfBookingFee, tourServiceFee: a.tourServiceFee, depositPercent: a.depositPercent },
        tours: { cutoffTime: a.cutoffTime, overtimePerHour: a.overtimePerHour },
      },
    });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "settings.create_version", entity: "settingsVersions", entityId: String(version), detail: `from ${a.effectiveFrom}, ref ${a.approvalRef.trim()}` });
    return { version };
  },
});

// ───────────────────────── fare tables (draft → approved) ─────────────────────────

export const fareTables = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    const docs = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").take(50);
    // The table in force may be older than the newest 50 versions: find it on its own and list it too.
    const inForce = await fareTableFor(ctx, me.tenantId, args.onDate).catch(() => null);
    if (inForce && !docs.some((d) => d.version === inForce.version)) {
      const row = await fareTableByVersion(ctx, me.tenantId, inForce.version);
      docs.push(row);
    }
    const destinations = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", me.tenantId)).take(100);
    return {
      inForceVersion: inForce?.version ?? null,
      destinations: destinations.map((d) => ({ slug: d.slug, name: d.name })),
      tables: docs.map((d) => ({ version: d.version, effectiveFrom: d.effectiveFrom, approvalRef: d.lguApprovalRef, entries: d.entries })),
    };
  },
});

const fareEntries = v.array(v.object({ destinationSlug: v.string(), fare: v.number() }));

async function resolveEntries(ctx: Parameters<typeof requirePermission>[0], tenantId: Id<"tenants">, entries: { destinationSlug: string; fare: number }[]) {
  if (entries.length === 0 || entries.length > 100) throw new ConvexError({ code: "invalid_fare_table" });
  const seen = new Set<string>();
  const out = [];
  for (const e of entries) {
    if (seen.has(e.destinationSlug)) throw new ConvexError({ code: "duplicate_destination", destinationSlug: e.destinationSlug });
    seen.add(e.destinationSlug);
    assertRange("fare", e.fare, 0, 5000 * PESO);
    const d = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId).eq("slug", e.destinationSlug)).unique();
    if (!d) throw new ConvexError({ code: "unknown_destination", destinationSlug: e.destinationSlug });
    out.push({ destinationSlug: d.slug, destinationName: d.name, fare: e.fare });
  }
  return out;
}

/**
 * A fare table replaces the whole table in force: a destination left out would become unbookable.
 * So every destination priced today must stay priced.
 */
async function assertCoversCurrentTable(ctx: Parameters<typeof requirePermission>[0], tenantId: Id<"tenants">, entries: { destinationSlug: string }[]) {
  const current = await fareTableFor(ctx, tenantId, localDate(Date.now())).catch(() => null);
  if (!current) return;
  const priced = new Set(entries.map((e) => e.destinationSlug));
  const missing = current.entries.filter((e) => !priced.has(e.destinationId)).map((e) => e.destinationName);
  if (missing.length > 0) throw new ConvexError({ code: "fare_table_missing_destinations", missing });
}

/** D-10: a new fare table starts as a draft. Drafts are never used for quotes. */
export const createFareDraft = mutation({
  args: { effectiveFrom: v.string(), entries: fareEntries },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    assertDate(args.effectiveFrom);
    const entries = await resolveEntries(ctx, me.tenantId, args.entries);
    await assertCoversCurrentTable(ctx, me.tenantId, entries);
    const latest = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").first();
    const version = (latest?.version ?? 0) + 1;
    await ctx.db.insert("fareTables", { tenantId: me.tenantId, version, effectiveFrom: args.effectiveFrom, lguApprovalRef: null, entries });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.create_draft", entity: "fareTables", entityId: String(version) });
    return { version };
  },
});

async function fareTableByVersion(ctx: Parameters<typeof requirePermission>[0], tenantId: Id<"tenants">, version: number) {
  const t = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenantId).eq("version", version)).unique();
  if (!t) throw new ConvexError({ code: "fare_table_not_found" });
  return t;
}

export const updateFareDraft = mutation({
  args: { version: v.number(), effectiveFrom: v.string(), entries: fareEntries },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    const t = await fareTableByVersion(ctx, me.tenantId, args.version);
    if (t.lguApprovalRef !== null) throw new ConvexError({ code: "fare_table_approved" });
    assertDate(args.effectiveFrom);
    const entries = await resolveEntries(ctx, me.tenantId, args.entries);
    await assertCoversCurrentTable(ctx, me.tenantId, entries);
    await ctx.db.patch("fareTables", t._id, { effectiveFrom: args.effectiveFrom, entries });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.update_draft", entity: "fareTables", entityId: String(t.version) });
    return null;
  },
});

/** D-10: mark a draft approved with the LGU reference. From its effective date it is in force. */
export const approveFareTable = mutation({
  args: {
    version: v.number(),
    approvalRef: v.string(),
    /** The fares and date on the approver's screen: saved and approved in one step, so no other edit slips in between. */
    effectiveFrom: v.optional(v.string()),
    entries: v.optional(fareEntries),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    const t = await fareTableByVersion(ctx, me.tenantId, args.version);
    if (t.lguApprovalRef !== null) throw new ConvexError({ code: "fare_table_approved" });
    if ((args.effectiveFrom === undefined) !== (args.entries === undefined)) throw new ConvexError({ code: "invalid_fare_table" });
    let { effectiveFrom, entries } = t;
    if (args.effectiveFrom !== undefined && args.entries !== undefined) {
      assertDate(args.effectiveFrom);
      effectiveFrom = args.effectiveFrom;
      entries = await resolveEntries(ctx, me.tenantId, args.entries);
    }
    await assertCoversCurrentTable(ctx, me.tenantId, entries);
    const ref = cleanRef(args.approvalRef);
    await ctx.db.patch("fareTables", t._id, { effectiveFrom, entries, lguApprovalRef: ref });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.approve", entity: "fareTables", entityId: String(t.version), detail: `from ${effectiveFrom}, ref ${ref}` });
    return null;
  },
});

// ───────────────────────── verification ─────────────────────────

export const drivers = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = [];
    for (const status of ["pending", "approved", "suspended", "rejected"] as const) {
      const docs = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).take(200);
      for (const d of docs) {
        const p = await ctx.db.get("profiles", d.profileId);
        rows.push({ _id: d._id, name: p?.name ?? "", username: p?.username ?? "", todaMemberNo: d.todaMemberNo, plate: d.plate, status: d.status, rating: d.rating, tripCount: d.tripCount, hasSmartphone: d.hasSmartphone });
      }
    }
    return rows;
  },
});

/** D-10: approve, reject or suspend a driver. Suspending takes them off duty at once. */
export const setDriverStatus = mutation({
  args: { driverId: v.id("drivers"), status: v.union(v.literal("approved"), v.literal("rejected"), v.literal("suspended")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const driver = await ctx.db.get("drivers", args.driverId);
    if (!driver || driver.tenantId !== me.tenantId) throw new ConvexError({ code: "driver_not_found" });
    // Rejecting is for applicants. An active driver is suspended, which keeps a trip under way finishable.
    if (args.status === "rejected" && driver.status !== "pending") throw new ConvexError({ code: "invalid_status_change", from: driver.status, to: args.status });
    await ctx.db.patch("drivers", driver._id, { status: args.status });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "driver.set_status", entity: "drivers", entityId: driver._id, detail: `${driver.status} -> ${args.status}` });
    if (args.status !== "approved") await takeDriverOffDuty(ctx, { ...driver, status: args.status });
    return null;
  },
});

export const resorts = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const docs = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200);
    return docs.map((r) => ({ _id: r._id, name: r.name, permit: r.permit, tier: verificationTier(r.permit, args.onDate) }));
  },
});

/** D-10: record the resort's permit. The tier (and online booking) follows from it. */
export const setResortPermit = mutation({
  args: {
    resortId: v.id("resorts"),
    permit: v.union(v.object({ status: v.union(v.literal("on_file"), v.literal("in_process")), expiresOn: v.union(v.string(), v.null()) }), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const resort = await ctx.db.get("resorts", args.resortId);
    if (!resort || resort.tenantId !== me.tenantId) throw new ConvexError({ code: "unknown_resort" });
    if (args.permit?.expiresOn) assertDate(args.permit.expiresOn);
    await ctx.db.patch("resorts", resort._id, { permit: args.permit });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "resort.set_permit", entity: "resorts", entityId: resort._id, detail: args.permit ? `${args.permit.status}, expires ${args.permit.expiresOn ?? "none"}` : "removed" });
    return null;
  },
});

// ───────────────────────── reports (D-09) ─────────────────────────

export const reports = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const out = [];
    for (const status of ["open", "resolved"] as const) {
      const docs = await ctx.db.query("reports").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).order("desc").take(100);
      for (const r of docs) {
        const driver = await ctx.db.get("drivers", r.driverId);
        const driverProfile = driver ? await ctx.db.get("profiles", driver.profileId) : null;
        const reporter = await ctx.db.get("profiles", r.reporterId);
        const booking = r.bookingId ? await ctx.db.get("bookings", r.bookingId) : null;
        out.push({
          _id: r._id, _creationTime: r._creationTime, status: r.status, serious: r.serious, text: r.text,
          category: r.category, categoryLabel: REPORT_CATEGORIES[r.category as keyof typeof REPORT_CATEGORIES]?.label ?? r.category,
          driverId: r.driverId, driverName: driverProfile?.name ?? "", plate: driver?.plate ?? "", driverStatus: driver?.status ?? null,
          reporterFirstName: reporter?.name.split(" ")[0] ?? "Tourist", tripCode: booking?.tripCode ?? null,
          photoUrls: (await Promise.all(r.photoIds.map((id) => ctx.storage.getUrl(id)))).filter((u): u is string => u !== null),
        });
      }
    }
    return out;
  },
});

export const resolveReport = mutation({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const r = await ctx.db.get("reports", args.reportId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "report_not_found" });
    await ctx.db.patch("reports", r._id, { status: "resolved" });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "report.resolve", entity: "reports", entityId: r._id });
    return null;
  },
});

// ───────────────────────── demo reset (D-13) ─────────────────────────

/** Demo reset is allowed on local deployments and where DEMO_MODE=true, never on production. */
function demoResetAllowed() {
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
  return local || env.DEMO_MODE === "true";
}

export const demoStatus = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "demo:reset");
    return { resetAllowed: demoResetAllowed() };
  },
});

/**
 * D-13: one-click "Reset demo data". Wipes app data and re-seeds, keeping every demo login
 * (seeded profiles are re-linked to the same accounts). Email tourists get a fresh profile on
 * their next sign-in.
 */
export const resetDemo = mutation({
  args: {},
  returns: v.object({ relinked: v.number() }),
  handler: async (ctx) => {
    await requirePermission(ctx, "demo:reset");
    if (!demoResetAllowed()) throw new ConvexError({ code: "demo_reset_disabled" });
    const links = new Map<string, Id<"users">>();
    for await (const p of ctx.db.query("profiles")) if (p.userId) links.set(p.username, p.userId);
    await wipeAll(ctx);
    await seedDemo(ctx);
    let relinked = 0;
    for await (const p of ctx.db.query("profiles")) {
      const userId = links.get(p.username);
      if (userId && p.userId === null) {
        await ctx.db.patch("profiles", p._id, { userId });
        relinked++;
      }
    }
    return { relinked };
  },
});
