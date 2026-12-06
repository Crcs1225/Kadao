import { BOLINAO_PILOT, canBookOnline, certificateValid, guideListable, OPS_SETTINGS, opsSettingProblem, verificationTier } from "@kadao/core";
import { paginationOptsValidator, type PaginationOptions } from "convex/server";
import { ConvexError, v } from "convex/values";

import { components } from "./_generated/api";
import { env, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { notifyActiveRoles } from "./lib/notify";
import { takeDriverOffDuty } from "./lib/dispatch";
import { ridePlaces, routeEntries, terminalPlace } from "./lib/rideRoutes";
import { isStayDate } from "./lib/stayInventory";
import { enabledServices, fareTableFor, feeScheduleInForce, operationsVersionInForce, settingsInForce, terminalSetup } from "./lib/tenant";
import { launchService } from "./schema";
import { localDate } from "./lib/time";
import { demoPaymentsEnabled } from "./lib/gateway";
import { EMAIL_SIGN_IN_AVAILABLE } from "./auth";
import { REPORT_CATEGORIES } from "./safety";
import { seedDemo, seedSampleSales, seedTouristShowcase, wipeAll } from "./seed";
import { privateMediaUrl } from "./lib/privateMedia";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PESO = 100;

const healthCheck = v.object({
  id: v.string(), label: v.string(),
  status: v.union(v.literal("ready"), v.literal("setup"), v.literal("failed"), v.literal("paused"), v.literal("blocked"), v.literal("unknown")),
  detail: v.string(),
  action: v.optional(v.union(v.literal("create_terminal"), v.literal("initialize_queues"))),
});

type HealthResult = { status: "ready" | "setup" | "failed" | "paused" | "blocked" | "unknown"; detail: string; action?: "create_terminal" | "initialize_queues" };

/** Read-only readiness checks. Each probe reports its own error. */
export const platformHealth = query({
  args: { onDate: v.string() },
  returns: v.object({ tenant: v.string(), checks: v.array(healthCheck) }),
  handler: async (ctx, { onDate }) => {
    const admin = await requirePermission(ctx, "data:browse");
    if (!isStayDate(onDate)) throw new ConvexError({ code: "invalid_date" });
    const tenant = await ctx.db.get("tenants", admin.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const services = enabledServices(tenant);
    const ready = (detail: string): HealthResult => ({ status: "ready", detail });
    const setup = (detail: string, action?: HealthResult["action"]): HealthResult => ({ status: "setup", detail, ...(action ? { action } : {}) });
    const paused = (): HealthResult => ({ status: "paused", detail: "This service is set to Coming soon." });
    async function inspect(id: string, label: string, read: () => Promise<HealthResult>, missing?: { code: string; detail: string }) {
      try {
        return { id, label, ...await read() };
      } catch (error) {
        if (missing && error instanceof ConvexError && error.data?.code === missing.code) {
          return { id, label, ...setup(missing.detail) };
        }
        return { id, label, status: "failed" as const, detail: "This backend check could not run. Check Convex function logs." };
      }
    }

    const settings = operationsVersionInForce(ctx, tenant._id, onDate);
    const candidateLimit = 25;
    const missingCandidate = (count: number, detail: string): HealthResult => count > candidateLimit
      ? { status: "unknown", detail: "No eligible record was found in the first 25 results. Check the remaining records in the module." }
      : setup(detail);
    const checks = await Promise.all([
      inspect("settings", "Operations settings", async () => {
        const version = await settings;
        if (version) return ready(`Version v${version.version} is in force.`);
        const upcoming = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
        return upcoming?.approvalRef && upcoming.effectiveFrom > onDate
          ? setup(`Version v${upcoming.version} is scheduled for ${upcoming.effectiveFrom}. Operations remain unavailable until then.`)
          : await feeScheduleInForce(ctx, tenant._id, onDate)
            ? setup("Publish the initial operations settings with the TODA agreement reference.")
            : { status: "blocked", detail: "The first operations version requires an effective published fee schedule." };
      }),
      inspect("fees", "Kadao fees", async () => {
        const version = await settings;
        const schedule = await feeScheduleInForce(ctx, tenant._id, onDate);
        if (!version && schedule) return { status: "blocked", detail: `Fee schedule v${schedule.version} is approved. Publish operations settings before it can apply at checkout.` };
        if (!version) {
          const latest = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
          return setup(latest?.status === "pending" ? `Initial fee schedule v${latest.version} awaits Super Admin publication.`
            : latest?.status === "approved" ? `Approved fee schedule v${latest.version} starts on ${latest.effectiveFrom}. Operations can be published once it takes effect.`
            : latest?.status === "rejected" ? "The initial fee draft was closed. Review its note and submit a corrected draft."
            : "Draft the initial fees and have a Super Admin publish them before publishing the first operations version.");
        }
        if (schedule) return ready(`Approved fee schedule v${schedule.version} is in force.`);
        const latest = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
        const fallback = `New bookings currently use the fees saved in operations v${version.version}.`;
        if (latest?.status === "pending") return setup(`Fee schedule v${latest.version} awaits Super Admin publication. ${fallback}`);
        if (latest?.status === "rejected") return setup(`A reviewer sent fee schedule v${latest.version} back. Review the note in Fees. ${fallback}`);
        if (latest?.status === "approved") return ready(`Fee schedule v${latest.version} starts on ${latest.effectiveFrom}. ${fallback}`);
        return ready(`No separate fee schedule is required. ${fallback}`);
      }),
      inspect("fares", "Official fares", async () => {
        try {
          const table = await fareTableFor(ctx, tenant._id, onDate);
          return table.entries.length ? ready(`Approved fare table v${table.version} has ${table.entries.length} destinations.`) : setup("Add destinations to the approved fare table.");
        } catch (error) {
          if (!(error instanceof ConvexError) || error.data?.code !== "no_fare_table_in_force") throw error;
          const latest = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
          if (latest?.lguApprovalRef && latest.effectiveFrom > onDate) {
            return setup(`Approved fare table v${latest.version} takes effect on ${latest.effectiveFrom}.`);
          }
          if (latest?.lguNote) return setup(`The LGU sent fare table v${latest.version} back. Review its note, correct the draft, and submit it for publication.`);
          if (latest) return setup(`Fare table v${latest.version} is awaiting Super Admin publication. Official fare quotes are unavailable until it takes effect.`);
          return setup("Create a fare draft for Super Admin publication.");
        }
      }),
      inspect("dispatch", "Terminal and dispatch queues", async () => {
        const terminal = await terminalSetup(ctx, tenant._id);
        switch (terminal.state) {
          case "missing_terminal":
            return setup("No TODA terminal is configured for this town.", "create_terminal");
          case "missing_queues":
            return setup("The terminal exists but is missing a ride or tour queue. Initialize the missing queues without changing existing lines.", "initialize_queues");
          case "invalid_queues":
            return { status: "failed", detail: "The terminal has duplicate queues or a queue assigned to another town. Check the Convex records before repair." };
          case "ready":
            return ready(`${terminal.name} has a ride queue and a tour queue.`);
        }
      }),
      inspect("drivers", "Driver dispatch setup", async () => {
        if (!services.rides && !services.tours) return paused();
        const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(candidateLimit + 1);
        for (const driver of drivers.slice(0, candidateLimit)) {
          const profile = await ctx.db.get("profiles", driver.profileId);
          if (profile && profile.tenantId === tenant._id && !profile.suspended && profile.activeRole === "driver") {
            return ready("At least one approved driver has an active driver profile. Queue check-ins vary throughout the day.");
          }
        }
        return missingCandidate(drivers.length, "Approve a driver and verify their account is active in the driver console.");
      }),
      inspect("stays", "Online stay setup", async () => {
        if (!services.stays) return paused();
        const resorts = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).take(candidateLimit + 1);
        for (const resort of resorts.slice(0, candidateLimit)) {
          if (!resort.ownerId || !canBookOnline(verificationTier(resort.permit, onDate))) continue;
          const owner = await ctx.db.get("profiles", resort.ownerId);
          if (!owner || owner.tenantId !== tenant._id || owner.suspended || !owner.roles.includes("resort")) continue;
          const room = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first();
          if (room?.tenantId === tenant._id) return ready("At least one verified stay has an active owner and a room configured.");
        }
        return missingCandidate(resorts.length, "Add a room to a verified stay with an active owner to enable online bookings.");
      }),
      inspect("restaurants", "Restaurant listings", async () => {
        if (!services.restaurants) return paused();
        const listing = await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).first();
        return listing ? ready("At least one restaurant is approved.") : setup("Approve the first restaurant or set the service to Coming soon.");
      }),
      inspect("guides", "Public guide listings", async () => {
        if (!services.guides) return paused();
        const guides = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(candidateLimit + 1);
        return guides.slice(0, candidateLimit).some((guide) => guide.visible && guideListable(guide, onDate))
          ? ready("At least one approved guide is visible and has a valid certificate.")
          : missingCandidate(guides.length, "Publish an approved guide with a valid certificate or set the service to Coming soon.");
      }),
      inspect("tours", "Tour packages", async () => {
        if (!services.tours) return paused();
        const tour = await ctx.db.query("tours").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).first();
        return tour ? ready("At least one tour package is configured.") : setup("Add a tour package or set the service to Coming soon.");
      }),
    ]);
    checks.push(
      { id: "payments", label: "Online payments", ...setup(demoPaymentsEnabled()
        ? "Demo payments are enabled. A live gateway has not been connected."
        : "A live gateway has not been connected. External checkout is unavailable.") },
      { id: "legacyEmail", label: "Legacy email sign-in", ...(EMAIL_SIGN_IN_AVAILABLE
        ? ready("Legacy email settings passed configuration checks.")
        : { status: "paused" as const, detail: "Legacy email sign-up and recovery are disabled or unconfigured. Clerk sign-in is separate." }) },
    );
    return { tenant: tenant.name, checks };
  },
});

export const setupDispatch = mutation({
  args: { terminal: v.optional(v.object({ name: v.string(), code: v.string(), lat: v.number(), lng: v.number() })) },
  returns: v.null(),
  handler: async (ctx, { terminal }) => {
    const actor = await requirePermission(ctx, "data:edit");
    const current = await ctx.db.query("terminals").withIndex("by_tenantId", (q) => q.eq("tenantId", actor.tenantId)).first();
    if (current && terminal) throw new ConvexError({ code: "terminal_already_configured" });
    if (!current && !terminal) throw new ConvexError({ code: "terminal_missing" });
    let terminalId = current?._id;
    if (!terminalId && terminal) {
      const name = terminal.name.trim();
      const code = terminal.code.trim().toUpperCase();
      if (!name || name.length > 80 || !/^[A-Z0-9-]{3,32}$/.test(code)) throw new ConvexError({ code: "invalid_terminal_setup" });
      const { lat, lng } = terminal;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        throw new ConvexError({ code: "invalid_terminal_setup" });
      }
      terminalId = await ctx.db.insert("terminals", { tenantId: actor.tenantId, name, code, location: { lat, lng } });
    }
    if (!terminalId) throw new ConvexError({ code: "terminal_missing" });
    const activeTerminalId = terminalId;
    const created: string[] = [];
    for (const rotation of ["ride", "tour"] as const) {
      const queue = await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) =>
        q.eq("terminalId", activeTerminalId).eq("rotation", rotation)).unique();
      if (queue && queue.tenantId !== actor.tenantId) throw new ConvexError({ code: "terminal_queue_inconsistent" });
      if (!queue) {
        await ctx.db.insert("queues", { tenantId: actor.tenantId, terminalId: activeTerminalId, rotation, line: [], skipsUsed: {}, skipsDate: "" });
        created.push(rotation);
      }
    }
    if (created.length) await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "dispatch.setup", entity: "terminals", entityId: activeTerminalId, detail: created.join(", ") });
    return null;
  },
});

export const setServiceAvailability = mutation({
  args: { service: launchService, enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { service, enabled }) => {
    const admin = await requirePermission(ctx, "queue_rules:edit");
    if (admin.activeRole !== "super_admin") throw new ConvexError({ code: "forbidden" });
    const tenant = await ctx.db.get("tenants", admin.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const services = enabledServices(tenant);
    if (services[service] === enabled) return null;
    await ctx.db.patch("tenants", tenant._id, { services: { ...services, [service]: enabled } });
    await audit(ctx, { tenantId: tenant._id, actorId: admin._id, action: "service.launch_changed", entity: "tenants", entityId: tenant._id, detail: `${service} ${enabled ? "opened" : "paused"}` });
    return null;
  },
});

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

const settingsRow = (s: Doc<"settingsVersions">) => ({ version: s.version, effectiveFrom: s.effectiveFrom, approvalRef: s.approvalRef, settings: s.settings });
const fareRow = (d: Doc<"fareTables">) => ({
  version: d.version, revision: d.revision ?? 0, effectiveFrom: d.effectiveFrom, approvalRef: d.lguApprovalRef, entries: d.entries, routes: d.routes ?? [],
  approvedInApp: d.approvedBy !== undefined, lguNote: d.lguNote ?? null,
});

/** Recent settings versions, newest first, with the one in force today. */
export const settings = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "queue_rules:edit");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    const versions = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").take(50);
    const inForce = await settingsInForce(ctx, tenant, args.onDate).catch((error: unknown) => {
      if (error instanceof ConvexError && error.data?.code === "no_settings_in_force") return null;
      throw error;
    });
    const starting = !inForce && me.activeRole === "super_admin" && !versions.some((version) => version.approvalRef !== null);
    const initialFeeSchedule = starting ? await feeScheduleInForce(ctx, tenant._id, args.onDate) : null;
    return {
      inForceVersion: inForce?.version ?? null,
      inForceSettings: inForce?.config ?? null,
      initialSettings: starting ? { ...BOLINAO_PILOT, id: tenant.slug, name: tenant.name } : null,
      initialFeeSchedule: initialFeeSchedule?.version ?? null,
      versions: versions.map(settingsRow), services: enabledServices(tenant), canManageServices: me.activeRole === "super_admin",
    };
  },
});

export const settingsPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "queue_rules:edit");
    const result = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").paginate(pageOptions(args.paginationOpts));
    return { ...result, page: result.page.map(settingsRow) };
  },
});

/** Move the first published version forward while no bookings can use it yet. */
export const activateInitialSettings = mutation({
  args: { version: v.number() },
  returns: v.null(),
  handler: async (ctx, { version }) => {
    const actor = await requirePermission(ctx, "queue_rules:edit");
    if (actor.activeRole !== "super_admin") throw new ConvexError({ code: "forbidden" });
    const today = localDate(Date.now());
    if (await operationsVersionInForce(ctx, actor.tenantId, today)) {
      throw new ConvexError({ code: "initial_settings_already_published" });
    }
    const scheduled = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) =>
      q.eq("tenantId", actor.tenantId).eq("version", version)).unique();
    if (!scheduled || scheduled.approvalRef === null || scheduled.effectiveFrom <= today) {
      throw new ConvexError({ code: "settings_schedule_changed" });
    }
    if (!(await feeScheduleInForce(ctx, actor.tenantId, today))) {
      throw new ConvexError({ code: "initial_fees_need_approval" });
    }
    await ctx.db.patch("settingsVersions", scheduled._id, { effectiveFrom: today });
    await audit(ctx, { tenantId: actor.tenantId, actorId: actor._id, action: "settings.activate_initial",
      entity: "settingsVersions", entityId: String(version), detail: `${scheduled.effectiveFrom} to ${today}` });
    return null;
  },
});

/** Publish a new version of operational rules, preserving the settings attached to existing bookings. */
export const createSettingsVersion = mutation({
  args: {
    effectiveFrom: v.string(),
    approvalRef: v.string(),
    values: v.record(v.string(), v.union(v.number(), v.string())),
    initial: v.optional(v.boolean()),
  },
  handler: async (ctx, a) => {
    const me = await requirePermission(ctx, "queue_rules:edit");
    const tenant = await ctx.db.get("tenants", me.tenantId);
    if (!tenant) throw new ConvexError({ code: "tenant_not_found" });
    if (!isStayDate(a.effectiveFrom)) throw new ConvexError({ code: "invalid_date" });
    if (a.effectiveFrom < localDate(Date.now())) throw new ConvexError({ code: "effective_date_in_past" });
    const ref = cleanRef(a.approvalRef);
    const today = localDate(Date.now());
    const current = await operationsVersionInForce(ctx, tenant._id, today);
    let initialSchedule = null;
    if (!current) {
      if (me.activeRole !== "super_admin") throw new ConvexError({ code: "forbidden" });
      for await (const version of ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id))) {
        if (version.approvalRef !== null) throw new ConvexError({ code: "settings_already_scheduled" });
      }
      initialSchedule = await feeScheduleInForce(ctx, tenant._id, today);
      if (!initialSchedule) throw new ConvexError({ code: "initial_fees_need_approval" });
    } else if (a.initial) {
      throw new ConvexError({ code: "initial_settings_already_published" });
    }
    const c = current ? (await settingsInForce(ctx, tenant, today)).config : BOLINAO_PILOT;
    const next = {
      queue: { ...c.queue }, tours: { ...c.tours }, restaurants: { ...c.restaurants }, stays: { ...c.stays }, guides: { ...c.guides }, refunds: { ...c.refunds },
      fees: { ...c.fees, ...initialSchedule?.fees },
    };
    const changed: string[] = [];
    for (const [key, value] of Object.entries(a.values)) {
      const setting = OPS_SETTINGS.find((s) => `${s.group}.${s.key}` === key);
      if (!setting) throw new ConvexError({ code: "invalid_setting", setting: key });
      const problem = opsSettingProblem(setting, value);
      if (problem) throw new ConvexError({ code: "invalid_setting", setting: key, problem });
      const group = next[setting.group] as Record<string, number | string>;
      if (key === "fees.depositPercent" && group[setting.key] !== value && me.activeRole !== "super_admin") {
        throw new ConvexError({ code: "deposit_requires_super_admin" });
      }
      if (group[setting.key] !== value) changed.push(`${setting.label}: ${String(group[setting.key])} → ${String(value)}`);
      group[setting.key] = value;
    }
    const latest = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").first();
    const version = (latest?.version ?? 0) + 1;
    await ctx.db.insert("settingsVersions", { tenantId: me.tenantId, version, effectiveFrom: a.effectiveFrom, approvalRef: ref, settings: next });
    await audit(ctx, {
      tenantId: me.tenantId, actorId: me._id, action: "settings.create_version", entity: "settingsVersions", entityId: String(version),
      detail: `from ${a.effectiveFrom}, ref ${ref}${changed.length ? `. ${changed.join("; ")}` : ""}`.slice(0, 4000),
    });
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
    const places = await ridePlaces(ctx, me.tenantId, { allowMissingTerminal: true });
    const destinations = await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", me.tenantId)).take(100);
    return {
      inForceVersion: inForce?.version ?? null,
      destinations: destinations.map((d) => ({ slug: d.slug, name: d.name })),
      tables: docs.map(fareRow),
      places,
    };
  },
});

export const addRideCatalogPlace = mutation({
  args: {
    name: v.string(),
    category: v.union(v.literal("restaurant"), v.literal("hotel"), v.literal("resort"), v.literal("transient"), v.literal("landmark")),
    location: v.optional(v.object({ lat: v.number(), lng: v.number() })),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    const name = args.name.trim();
    const location = args.location;
    if (!name || name.length > 120 ||
        (location && (!Number.isFinite(location.lat) || !Number.isFinite(location.lng) || Math.abs(location.lat) > 90 || Math.abs(location.lng) > 180))) {
      throw new ConvexError({ code: "invalid_ride_place" });
    }
    const existing = await ctx.db.query("rideCatalogPlaces").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200);
    if (existing.length >= 200) throw new ConvexError({ code: "ride_place_limit" });
    const id = await ctx.db.insert("rideCatalogPlaces", { tenantId: me.tenantId, name, category: args.category, location });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.add_ride_place", entity: "rideCatalogPlaces", entityId: id, detail: name });
    return null;
  },
});

export const farePage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    const result = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").paginate(pageOptions(args.paginationOpts));
    return { ...result, page: result.page.map(fareRow) };
  },
});

async function resolveRoutes(ctx: Parameters<typeof requirePermission>[0], tenantId: Id<"tenants">, routes: NonNullable<Doc<"fareTables">["routes"]>, entries: { destinationSlug: string }[]) {
  if (routes.length > 100) throw new ConvexError({ code: "invalid_fare_table" });
  const places = new Set((await ridePlaces(ctx, tenantId, { allowMissingTerminal: true })).map((place) => place.id));
  const terminalDestinations = new Set(entries.map((entry) => entry.destinationSlug));
  const seen = new Set<string>();
  for (const route of routes) {
    const key = JSON.stringify([route.from, route.to]);
    if (route.from === route.to || seen.has(key) || !places.has(route.from) || !places.has(route.to) || (route.from === terminalPlace && terminalDestinations.has(route.to))) {
      throw new ConvexError({ code: "invalid_ride_route" });
    }
    seen.add(key);
    assertRange("fare", route.fare, 0, 5000 * PESO);
  }
  return routes;
}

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
async function fareTableOrNull(ctx: QueryCtx, tenantId: Id<"tenants">, onDate: string) {
  try {
    return await fareTableFor(ctx, tenantId, onDate);
  } catch (error) {
    if (error instanceof ConvexError && error.data?.code === "no_fare_table_in_force") return null;
    throw error;
  }
}

async function assertCoversCurrentTable(ctx: QueryCtx, tenantId: Id<"tenants">, entries: { destinationSlug: string }[], onDate = localDate(Date.now())) {
  const current = await fareTableOrNull(ctx, tenantId, onDate);
  if (!current) return;
  const priced = new Set(entries.map((e) => e.destinationSlug));
  const missing = current.entries.filter((e) => !priced.has(e.destinationId)).map((e) => e.destinationName);
  if (missing.length > 0) throw new ConvexError({ code: "fare_table_missing_destinations", missing });
}

/** D-10: a new fare table starts as a draft. Drafts are never used for quotes. */
export const createFareDraft = mutation({
  args: { effectiveFrom: v.string(), entries: fareEntries, routes: v.optional(routeEntries) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    assertDate(args.effectiveFrom);
    const entries = await resolveEntries(ctx, me.tenantId, args.entries);
    await assertCoversCurrentTable(ctx, me.tenantId, entries);
    const latest = await ctx.db.query("fareTables").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId)).order("desc").first();
    const version = (latest?.version ?? 0) + 1;
    const routes = args.routes === undefined
      ? (await fareTableFor(ctx, me.tenantId, localDate(Date.now())).catch(() => null))?.routes
      : await resolveRoutes(ctx, me.tenantId, args.routes, entries);
    await ctx.db.insert("fareTables", { tenantId: me.tenantId, version, effectiveFrom: args.effectiveFrom, lguApprovalRef: null, entries, routes });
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
  args: { version: v.number(), revision: v.optional(v.number()), effectiveFrom: v.string(), entries: fareEntries, routes: v.optional(routeEntries) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    const t = await fareTableByVersion(ctx, me.tenantId, args.version);
    if (t.lguApprovalRef !== null) throw new ConvexError({ code: "fare_table_approved" });
    // The previous web release can edit an untouched draft during the backend-first rollout.
    if ((t.revision ?? 0) !== (args.revision ?? 0)) throw new ConvexError({ code: "fare_draft_changed" });
    assertDate(args.effectiveFrom);
    const entries = await resolveEntries(ctx, me.tenantId, args.entries);
    await assertCoversCurrentTable(ctx, me.tenantId, entries);
    const routes = args.routes === undefined ? t.routes : await resolveRoutes(ctx, me.tenantId, args.routes, entries);
    await ctx.db.patch("fareTables", t._id, { effectiveFrom: args.effectiveFrom, entries, routes, lguNote: undefined, revision: (t.revision ?? 0) + 1 });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.update_draft", entity: "fareTables", entityId: String(t.version) });
    return null;
  },
});

/**
 * D-10 (decided 2026-12-01): a Super Admin publishes a fare draft and records its
 * ordinance or resolution number. From its effective date (never earlier than today) it is in force.
 */
const routePair = ({ from, to }: { from: string; to: string }) => JSON.stringify([from, to]);

async function removedFareRoutes(ctx: QueryCtx, draft: Doc<"fareTables">, effectiveFrom: string) {
  const current = await fareTableOrNull(ctx, draft.tenantId, effectiveFrom);
  const retained = new Set([
    ...(draft.routes ?? []).map(routePair),
    ...draft.entries.map(({ destinationSlug }) => routePair({ from: terminalPlace, to: destinationSlug })),
  ]);
  return (current?.routes ?? []).filter((route) => !retained.has(routePair(route)));
}

export const previewFarePublication = query({
  args: { version: v.number() },
  handler: async (ctx, { version }) => {
    const actor = await requirePermission(ctx, "fares:approve");
    const draft = await fareTableByVersion(ctx, actor.tenantId, version);
    const today = localDate(Date.now());
    const effectiveFrom = draft.effectiveFrom < today ? today : draft.effectiveFrom;
    return { revision: draft.revision ?? 0, effectiveFrom, removedRoutes: await removedFareRoutes(ctx, draft, effectiveFrom) };
  },
});

export const approveFareTable = mutation({
  args: { version: v.number(), revision: v.number(), approvalRef: v.string(), removedRouteKeys: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:approve");
    const t = await fareTableByVersion(ctx, me.tenantId, args.version);
    if (t.lguApprovalRef !== null) throw new ConvexError({ code: "fare_table_approved" });
    if (t.lguNote) throw new ConvexError({ code: "fare_draft_returned" });
    if ((t.revision ?? 0) !== args.revision) throw new ConvexError({ code: "fare_draft_changed" });
    const ref = cleanRef(args.approvalRef);
    const today = localDate(Date.now());
    const effectiveFrom = t.effectiveFrom < today ? today : t.effectiveFrom;
    await assertCoversCurrentTable(ctx, me.tenantId, t.entries, effectiveFrom);
    const removed = await removedFareRoutes(ctx, t, effectiveFrom);
    const reviewed = new Set(args.removedRouteKeys ?? []);
    if (reviewed.size !== removed.length || removed.some((route) => !reviewed.has(routePair(route)))) {
      throw new ConvexError({ code: "fare_route_removals_need_review" });
    }
    await ctx.db.patch("fareTables", t._id, { lguApprovalRef: ref, approvedBy: me._id, approvedAt: Date.now(), lguNote: undefined, effectiveFrom });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.publish", entity: "fareTables", entityId: String(t.version), detail: `from ${effectiveFrom}, ref ${ref}` });
    await notifyAdmins(ctx, me.tenantId, "Fare table published", `A Super Admin published fare table v${t.version}, in force from ${effectiveFrom}.`);
    return null;
  },
});

/** LGU: send a fare draft back with a note. Kadao edits it (which clears the note) and it comes back. */
export const rejectFareTable = mutation({
  args: { version: v.number(), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:approve");
    const t = await fareTableByVersion(ctx, me.tenantId, args.version);
    if (t.lguApprovalRef !== null) throw new ConvexError({ code: "fare_table_approved" });
    const note = args.note.trim();
    if (note.length < 3 || note.length > 500) throw new ConvexError({ code: "invalid_reason" });
    await ctx.db.patch("fareTables", t._id, { lguNote: note, revision: (t.revision ?? 0) + 1 });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.reject", entity: "fareTables", entityId: String(t.version), detail: note });
    await notifyAdmins(ctx, me.tenantId, "Fare draft sent back", `The LGU sent fare draft v${t.version} back: ${note}`);
    return null;
  },
});

const notifyAdmins = (ctx: MutationCtx, tenantId: Id<"tenants">, title: string, body: string) =>
  notifyActiveRoles(ctx, tenantId, ["admin", "super_admin"], title, body);

// ───────────────────────── verification ─────────────────────────

export const createDriverAccount = mutation({
  args: {
    username: v.string(), password: v.string(), name: v.string(), todaMemberNo: v.string(),
    plate: v.string(), vehicle: v.union(v.literal("tricycle"), v.literal("motorbike")), hasSmartphone: v.boolean(),
  },
  returns: v.id("drivers"),
  handler: async (ctx, args) => {
    const admin = await requirePermission(ctx, "verification:manage");
    const username = args.username.trim().toLowerCase();
    const name = args.name.trim();
    const todaMemberNo = args.todaMemberNo.trim().toUpperCase();
    const plate = args.plate.trim().toUpperCase();
    if (!/^[a-z0-9_]{3,32}$/.test(username) || !name || name.length > 80 ||
        !todaMemberNo || todaMemberNo.length > 40 || !plate || plate.length > 20 ||
        args.password.length < 12 || args.password.length > 72) {
      throw new ConvexError({ code: "invalid_driver_account" });
    }

    const reserved = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).first();
    const existing = await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username });
    if (reserved || existing) throw new ConvexError({ code: "driver_username_taken" });

    const userId = await ctx.db.insert("users", {});
    const handle = await ctx.runMutation(components.authUsername.public.setUsername, { userId, username });
    if (!handle.success) throw new ConvexError({ code: "invalid_driver_account" });
    const credential = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, {
      userId, password: args.password, minimumLength: 12,
    });
    if (!credential.success) throw new ConvexError({ code: "invalid_driver_account" });

    const tenantId = admin.tenantId;
    const profileId = await ctx.db.insert("profiles", {
      tenantId, userId, username, name, phone: null, roles: ["driver"], activeRole: "driver", suspended: false,
    });
    const driverId = await ctx.db.insert("drivers", {
      tenantId, profileId, todaMemberNo, plate, vehicle: args.vehicle,
      vehicleDescription: args.vehicle === "tricycle" ? "Tricycle" : "Motorbike",
      status: "pending", hasSmartphone: args.hasSmartphone, yearsActive: 0, rating: 0, ratingCount: 0, tripCount: 0,
    });
    await audit(ctx, { tenantId, actorId: admin._id, action: "driver.create_account", entity: "drivers", entityId: driverId });
    return driverId;
  },
});

const verificationStatus = v.union(v.literal("pending"), v.literal("approved"), v.literal("suspended"), v.literal("rejected"));
const reportStatus = v.union(v.literal("open"), v.literal("resolved"));
const pageOptions = (options: PaginationOptions): PaginationOptions => ({
  ...options,
  numItems: Number.isSafeInteger(options.numItems) ? Math.max(1, Math.min(options.numItems, 50)) : 10,
  maximumRowsRead: 100,
  maximumBytesRead: 1024 * 1024,
});
const matches = (search: string | undefined, ...values: (string | null)[]) => {
  const needle = search?.trim().toLowerCase();
  return !needle || values.some((value) => value?.toLowerCase().includes(needle));
};

async function driverRow(ctx: QueryCtx, d: Doc<"drivers">) {
  const p = await ctx.db.get("profiles", d.profileId);
  return { _id: d._id, name: p?.name ?? "", username: p?.username ?? "", todaMemberNo: d.todaMemberNo, plate: d.plate, status: d.status, rating: d.rating, tripCount: d.tripCount, hasSmartphone: d.hasSmartphone };
}

export const driverPage = query({
  args: { paginationOpts: paginationOptsValidator, status: v.optional(verificationStatus), search: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const status = args.status;
    const result = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => {
      const tenant = q.eq("tenantId", me.tenantId);
      return status ? tenant.eq("status", status) : tenant;
    }).paginate(pageOptions(args.paginationOpts));
    const rows = await Promise.all(result.page.map((row) => driverRow(ctx, row)));
    return { ...result, page: rows.filter((row) => matches(args.search, row.name, row.username, row.todaMemberNo, row.plate)) };
  },
});

export const driverCapacity = query({
  args: { activeDrivers: v.array(v.id("drivers")) },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { activeDrivers }) => {
    const me = await requirePermission(ctx, "verification:manage");
    const approved = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "approved")).take(1001);
    if (!approved.length || approved.length > 1000) return null;
    const active = new Set(activeDrivers);
    return Math.round(approved.filter((driver) => active.has(driver._id)).length / approved.length * 100);
  },
});

export const drivers = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = [];
    for (const status of ["pending", "approved", "suspended", "rejected"] as const) {
      const docs = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).take(200);
      for (const d of docs) {
        rows.push(await driverRow(ctx, d));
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

const resortRow = (r: Doc<"resorts">, onDate: string) => ({ _id: r._id, name: r.name, stayType: r.stayType ?? "resort", promos: r.promos ?? [], permit: r.permit, tier: verificationTier(r.permit, onDate) });

export const resortPage = query({
  args: { onDate: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).paginate(pageOptions(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(result.page.map(async (row) => {
        const owner = row.ownerId ? await ctx.db.get("profiles", row.ownerId) : null;
        return { ...resortRow(row, args.onDate), owner: owner ? { name: owner.name, username: owner.username } : null };
      })),
    };
  },
});

export const resorts = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const docs = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200);
    return docs.map((r) => resortRow(r, args.onDate));
  },
});

/**
 * Link a resort listing to its owner's Kadao account (by email or username). The account gets the
 * resort role if it does not hold it yet; a previous owner is unlinked. Audited; the owner is told.
 */
export const assignResortOwner = mutation({
  args: { resortId: v.id("resorts"), account: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const resort = await ctx.db.get("resorts", args.resortId);
    if (!resort || resort.tenantId !== me.tenantId) throw new ConvexError({ code: "unknown_resort" });
    const handle = args.account.trim().toLowerCase();
    const owner = handle ? await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", handle)).unique() : null;
    if (!owner || owner.tenantId !== me.tenantId || owner.suspended) throw new ConvexError({ code: "owner_account_not_found" });
    if (owner._id === resort.ownerId) return null;
    const other = await ctx.db.query("resorts").withIndex("by_tenantId_and_ownerId", (q) => q.eq("tenantId", me.tenantId).eq("ownerId", owner._id)).first();
    if (other) throw new ConvexError({ code: "owner_has_resort", resort: other.name });
    if (!owner.roles.includes("resort")) await ctx.db.patch("profiles", owner._id, { roles: [...owner.roles, "resort"] });
    await ctx.db.patch("resorts", resort._id, { ownerId: owner._id });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "resort.assign_owner", entity: "resorts", entityId: resort._id, detail: `${owner.username}${resort.ownerId ? ` (replaced ${resort.ownerId})` : ""}` });
    await ctx.db.insert("notifications", {
      tenantId: me.tenantId, profileId: owner._id, type: "system", title: "Your resort listing is ready",
      body: `You now manage ${resort.name} on Kadao. Switch to your resort account to set rooms, rates and photos.`, bookingId: null, read: false,
    });
    return null;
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

// ───────────────────────── guides (P2-01) ─────────────────────────

async function guideRow(ctx: QueryCtx, g: Doc<"guides">, onDate: string) {
  const p = await ctx.db.get("profiles", g.profileId);
  return {
    _id: g._id, name: p?.name ?? "", username: p?.username ?? "", status: g.status, certificate: g.certificate,
    certificateValid: certificateValid(g.certificate, onDate), rating: g.rating, ratingCount: g.ratingCount, toursServed: g.toursServed,
  };
}

export const guidePage = query({
  args: { onDate: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const result = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).paginate(pageOptions(args.paginationOpts));
    return { ...result, page: await Promise.all(result.page.map((row) => guideRow(ctx, row, args.onDate))) };
  },
});

export const guides = query({
  args: { onDate: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const rows = [];
    for (const status of ["pending", "approved", "suspended", "rejected"] as const) {
      const docs = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).take(200);
      for (const g of docs) {
        rows.push(await guideRow(ctx, g, args.onDate));
      }
    }
    return rows;
  },
});

/** P2-01: approve a guide after checking the LGU certificate, or reject an applicant, or suspend / reinstate. */
export const setGuideStatus = mutation({
  args: { guideId: v.id("guides"), status: v.union(v.literal("approved"), v.literal("rejected"), v.literal("suspended")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "verification:manage");
    const g = await ctx.db.get("guides", args.guideId);
    if (!g || g.tenantId !== me.tenantId) throw new ConvexError({ code: "guide_not_found" });
    if (args.status === "approved" && !certificateValid(g.certificate, localDate(Date.now()))) throw new ConvexError({ code: "certificate_missing_or_expired" });
    if (args.status === "rejected" && g.status !== "pending") throw new ConvexError({ code: "invalid_status_change", from: g.status, to: args.status });
    await ctx.db.patch("guides", g._id, { status: args.status });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "guide.set_status", entity: "guides", entityId: g._id, detail: `${g.status} -> ${args.status}${g.certificate ? `, cert ${g.certificate.number} until ${g.certificate.expiresOn}` : ""}` });
    const title = args.status === "approved" ? "You are verified as a Kadao guide" : args.status === "suspended" ? "Your guide profile is paused" : "Your guide application was not approved";
    const body = args.status === "approved" ? "Tourists can now find and book you on the days you mark available." : "Contact the Kadao admin or the LGU tourism office.";
    await ctx.db.insert("notifications", { tenantId: g.tenantId, profileId: g.profileId, type: "system", title, body, bookingId: null, read: false });
    return null;
  },
});

// ───────────────────────── reports (D-09) ─────────────────────────

async function reportRow(ctx: QueryCtx, r: Doc<"reports">) {
  const [driver, reporter, booking] = await Promise.all([
    ctx.db.get("drivers", r.driverId), ctx.db.get("profiles", r.reporterId),
    r.bookingId ? ctx.db.get("bookings", r.bookingId) : null,
  ]);
  const driverProfile = driver ? await ctx.db.get("profiles", driver.profileId) : null;
  return {
    _id: r._id, _creationTime: r._creationTime, status: r.status, serious: r.serious, text: r.text,
    category: r.category, categoryLabel: REPORT_CATEGORIES[r.category as keyof typeof REPORT_CATEGORIES]?.label ?? r.category,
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
    const result = await reports.order("desc").paginate(pageOptions(args.paginationOpts));
    const records = result.page.filter((row) => !args.kind || (args.kind === "dispute") === (row.category === "overcharging"));
    const rows = await Promise.all(records.map((row) => reportRow(ctx, row)));
    return { ...result, page: rows.filter((row) => matches(args.search, row.categoryLabel, row.driverName, row.plate, row.reporterFirstName, row.tripCode, row.text)) };
  },
});

export const activeSos = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const rows = await ctx.db.query("sosEvents").withIndex("by_tenantId_and_acknowledgedAt", (q) =>
      q.eq("tenantId", me.tenantId).eq("acknowledgedAt", undefined)).order("desc").take(10);
    return await Promise.all(rows.map(async (row) => {
      const person = await ctx.db.get("profiles", row.profileId);
      return {
        id: row._id, time: row._creationTime, bookingId: row.bookingId, name: person?.name ?? "Kadao user",
        // Who to call: the person's own mobile and the emergency contact they saved on their account.
        phone: person?.phone ?? null, emergencyContact: person?.emergencyContact ?? null,
        lat: row.lat, lng: row.lng,
      };
    }));
  },
});

export const acknowledgeSos = mutation({
  args: { id: v.id("sosEvents") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const me = await requirePermission(ctx, "dispute:resolve");
    const event = await ctx.db.get("sosEvents", id);
    if (!event || event.tenantId !== me.tenantId) throw new ConvexError({ code: "report_not_found" });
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
    await seedSampleSales(ctx);
    await seedTouristShowcase(ctx);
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
