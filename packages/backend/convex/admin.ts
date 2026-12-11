import { BOLINAO_PILOT, canBookOnline, guideListable, OPS_SETTINGS, opsSettingProblem, verificationTier } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { env, mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";
import { isStayDate } from "./lib/stayInventory";
import { enabledServices, feeScheduleInForce, operationsVersionInForce, settingsInForce, terminalSetup } from "./lib/tenant";
import { launchService } from "./schema";
import { rateCardFor } from "./rideRates";
import { localDate } from "./lib/time";
import { demoPaymentsEnabled } from "./lib/gateway";
import { EMAIL_SIGN_IN_AVAILABLE } from "./auth";
import { seedDemo, seedSampleSales, seedTouristShowcase, wipeAll } from "./seed";
import { pageOptions } from "./lib/adminPages";


const healthCheck = v.object({
  id: v.string(), label: v.string(),
  status: v.union(v.literal("ready"), v.literal("setup"), v.literal("failed"), v.literal("paused"), v.literal("blocked"), v.literal("unknown")),
  detail: v.string(),
});

type HealthResult = { status: "ready" | "setup" | "failed" | "paused" | "blocked" | "unknown"; detail: string };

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
    const setup = (detail: string): HealthResult => ({ status: "setup", detail });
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
            ? setup("Publish the initial operations settings with an approval reference.")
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
      inspect("rates", "Ride rates", async () => {
        if (!services.rides && !services.tours) return paused();
        // Private charters (2026-12-07): rides are priced from Kadao's rate card, published by the Super Admin.
        const { version } = await rateCardFor(ctx, tenant._id);
        return version > 0 ? ready(`Ride rate card v${version} is in force.`) : setup("Publish the first ride rate card in Ride Rates. Until then tourists see the starting prices and production stays in setup.");
      }),
      inspect("privateFiles", "Private file links", async () => (env.MEDIA_URL_SECRET?.length ?? 0) >= 32
        ? ready("Links to report photos, payment screenshots and permits are signed and expire.")
        : setup("Set MEDIA_URL_SECRET (32+ random characters) on this Convex deployment. Until then, links to private files never expire.")),
      inspect("dispatch", "Dispatch area", async () => {
        // Private charters (2026-12-07): no physical terminal. The area and its rotations are created on first use.
        const area = await terminalSetup(ctx, tenant._id);
        switch (area.state) {
          case "missing_terminal":
          case "missing_queues":
            return ready("Created automatically with the first booking or when a driver goes online.");
          case "invalid_queues":
            return { status: "failed", detail: "The dispatch area has duplicate rotations or one assigned to another town. Check the Convex records before repair." };
          case "ready":
            return ready(`${area.name}: ride and tour rotations are in place.`);
        }
      }),
      inspect("drivers", "Driver dispatch setup", async () => {
        if (!services.rides && !services.tours) return paused();
        const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(candidateLimit + 1);
        for (const driver of drivers.slice(0, candidateLimit)) {
          const profile = await ctx.db.get("profiles", driver.profileId);
          if (profile && profile.tenantId === tenant._id && !profile.suspended && profile.activeRole === "driver") {
            return ready("At least one approved driver has an active driver profile. Drivers go online from the app during the day.");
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


// ───────────────────────── settings (versioned) ─────────────────────────

const settingsRow = (s: Doc<"settingsVersions">) => ({ version: s.version, effectiveFrom: s.effectiveFrom, approvalRef: s.approvalRef, settings: s.settings });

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
    // Start from what will be in force on that day, so a change already scheduled before it is kept.
    const c = current ? (await settingsInForce(ctx, tenant, a.effectiveFrom)).config : BOLINAO_PILOT;
    const next = {
      queue: { ...c.queue }, tours: { ...c.tours }, restaurants: { ...c.restaurants }, stays: { ...c.stays }, guides: { ...c.guides }, partners: { ...c.partners }, refunds: { ...c.refunds },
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
    // The newest version in force wins, so versions scheduled for later are issued again with this change
    // (unless they set the same value themselves); otherwise they would never take effect.
    const all = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", me.tenantId).lt("version", version)).order("desc").take(200);
    const scheduled = new Map<string, Doc<"settingsVersions">>();
    for (const s of all) {
      if (s.approvalRef === null || s.effectiveFrom <= a.effectiveFrom || scheduled.has(s.effectiveFrom)) continue;
      // A newer version with an earlier date already replaced this one.
      if (all.some((x) => x.version > s.version && x.approvalRef !== null && x.effectiveFrom <= s.effectiveFrom)) continue;
      scheduled.set(s.effectiveFrom, s);
    }
    let again = version;
    for (const s of [...scheduled.values()].sort((x, y) => x.effectiveFrom.localeCompare(y.effectiveFrom))) {
      const { config } = await settingsInForce(ctx, tenant, s.effectiveFrom, s);
      const merged = { queue: { ...config.queue }, tours: { ...config.tours }, restaurants: { ...config.restaurants }, stays: { ...config.stays }, guides: { ...config.guides }, partners: { ...config.partners }, refunds: { ...config.refunds }, fees: { ...config.fees } };
      for (const [key, value] of Object.entries(a.values)) {
        const setting = OPS_SETTINGS.find((x) => `${x.group}.${x.key}` === key)!;
        const group = merged[setting.group] as Record<string, number | string>;
        if (group[setting.key] === (c[setting.group] as unknown as Record<string, number | string>)[setting.key]) group[setting.key] = value;
      }
      await ctx.db.insert("settingsVersions", { tenantId: me.tenantId, version: ++again, effectiveFrom: s.effectiveFrom, approvalRef: s.approvalRef, settings: merged });
    }
    await audit(ctx, {
      tenantId: me.tenantId, actorId: me._id, action: "settings.create_version", entity: "settingsVersions", entityId: String(version),
      detail: `from ${a.effectiveFrom}, ref ${ref}${changed.length ? `. ${changed.join("; ")}` : ""}${again > version ? `. Scheduled versions issued again as ${version + 1} to ${again}` : ""}`.slice(0, 4000),
    });
    return { version };
  },
});

// ───────────────────────── ride places ─────────────────────────

/** Add a place tourists can pick for a ride (hotels, restaurants, landmarks). */
/** The town's own emergency numbers on every SOS page. 911 is always shown first and is not saved here. */
export const setEmergencyNumbers = mutation({
  args: { numbers: v.array(v.object({ label: v.string(), number: v.string(), verified: v.boolean() })) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "queue_rules:edit");
    const numbers = args.numbers.map((n) => ({ label: n.label.replace(/\s+/g, " ").trim(), number: n.number.replace(/\s+/g, " ").trim(), verified: n.verified }));
    const digits = (s: string) => s.replace(/\D/g, "").length;
    const bad = numbers.some((n) => n.label.length < 2 || n.label.length > 60 || !/^\+?[0-9 ()-]+$/.test(n.number) || digits(n.number) < 3 || digits(n.number) > 13);
    const labels = new Set(numbers.map((n) => n.label.toLowerCase()));
    if (bad || numbers.length > 12 || labels.size !== numbers.length) throw new ConvexError({ code: "invalid_emergency_numbers" });
    await ctx.db.patch("tenants", me.tenantId, { emergencyNumbers: numbers });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "safety.emergency_numbers", entity: "tenants", entityId: me.tenantId, detail: numbers.map((n) => `${n.label}: ${n.number}${n.verified ? "" : " (not checked)"}`).join("; ") });
    return null;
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

// ───────────────────────── old paths ─────────────────────────
// The admin pages moved to adminDrivers, adminPartners and adminReports (2026-12-11). These aliases keep the website
// that is still live working while the new one deploys; remove them once production serves the new website.
export { createDriverAccount, driverPage, driverCapacity, drivers, setDriverStatus, setDriverPapers } from "./adminDrivers";
export { resortPage, resorts, assignResortOwner, setResortPermit, guidePage, guides, setGuideStatus } from "./adminPartners";
export { reportPage, activeSos, acknowledgeSos, hasUrgentReports, reportDetail, reports, resolveReport } from "./adminReports";
