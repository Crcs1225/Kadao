import { BOLINAO_PILOT, dayText, guideListable, inServiceArea, OPS_SETTINGS, opsSettingProblem } from "@kadao/core";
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
        return { id, label, status: "failed" as const, detail: "This check could not run. Try again; if it stays, tell your developer." };
      }
    }

    const settings = operationsVersionInForce(ctx, tenant._id, onDate);
    const candidateLimit = 25;
    const missingCandidate = (count: number, detail: string): HealthResult => count > candidateLimit
      ? { status: "unknown", detail: "Nothing usable among the newest 25. Open the page to check the rest." }
      : setup(detail);
    const checks = await Promise.all([
      inspect("settings", "Booking rules", async () => {
        const version = await settings;
        if (version) return ready(`Version ${version.version} is in use.`);
        const upcoming = await ctx.db.query("settingsVersions").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
        return upcoming?.approvalRef && upcoming.effectiveFrom > onDate
          ? setup(`Version ${upcoming.version} starts on ${dayText(upcoming.effectiveFrom, true)}. Bookings stay closed until then.`)
          : await feeScheduleInForce(ctx, tenant._id, onDate)
            ? setup("Open Settings and publish the first booking rules.")
            : { status: "blocked", detail: "Publish the Kadao fees first, then the booking rules." };
      }),
      inspect("fees", "Kadao fees", async () => {
        const version = await settings;
        const schedule = await feeScheduleInForce(ctx, tenant._id, onDate);
        if (!version && schedule) return { status: "blocked", detail: `Version ${schedule.version} is published. It is used once the booking rules in Settings are published too.` };
        if (!version) {
          const latest = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
          return setup(latest?.status === "pending" ? `Version ${latest.version} waits for a Super Admin to publish it.`
            : latest?.status === "approved" ? `Version ${latest.version} starts on ${dayText(latest.effectiveFrom, true)}. Publish the booking rules after that.`
            : latest?.status === "rejected" ? "The first fees were sent back. Read the note and send a corrected draft."
            : "Write the first fees and publish them. The booking rules come after.");
        }
        if (schedule) return ready(`Version ${schedule.version} is in use.`);
        const latest = await ctx.db.query("feeSchedules").withIndex("by_tenantId_and_version", (q) => q.eq("tenantId", tenant._id)).order("desc").first();
        const fallback = "New bookings use the fees saved with the booking rules.";
        if (latest?.status === "pending") return setup(`Version ${latest.version} waits for a Super Admin to publish it. ${fallback}`);
        if (latest?.status === "rejected") return setup(`Version ${latest.version} was sent back. Read the note on the Kadao fees page. ${fallback}`);
        if (latest?.status === "approved") return ready(`Version ${latest.version} starts on ${dayText(latest.effectiveFrom, true)}. ${fallback}`);
        return ready(fallback);
      }),
      inspect("rates", "Ride prices", async () => {
        if (!services.rides && !services.tours) return paused();
        // Private charters (2026-12-07): rides are priced from Kadao's rate card, published by the Super Admin.
        const { version } = await rateCardFor(ctx, tenant._id);
        return version > 0 ? ready(`Version ${version} is in use.`) : setup("Publish the first prices on the Ride prices page. Until then tourists cannot book a ride.");
      }),
      inspect("privateFiles", "Private photos and papers", async () => (env.MEDIA_URL_SECRET?.length ?? 0) >= 32
        ? ready("Links to report photos, payment screenshots and permits stop working after a while.")
        : setup("Links to private files never stop working. Ask your developer to set MEDIA_URL_SECRET (32 or more random characters).")),
      inspect("dispatch", "Driver line", async () => {
        // Private charters (2026-12-07): no physical terminal. The area and its rotations are created on first use.
        const area = await terminalSetup(ctx, tenant._id);
        switch (area.state) {
          case "missing_terminal":
          case "missing_queues":
            return ready("Created automatically with the first booking or when a driver goes online.");
          case "invalid_queues":
            return { status: "failed", detail: "The driver line is set up twice or belongs to another town. Tell your developer." };
          case "ready":
            return ready(`${area.name}: the ride line and the tour line are ready.`);
        }
      }),
      inspect("drivers", "Drivers", async () => {
        if (!services.rides && !services.tours) return paused();
        const drivers = await ctx.db.query("drivers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(candidateLimit + 1);
        for (const driver of drivers.slice(0, candidateLimit)) {
          const profile = await ctx.db.get("profiles", driver.profileId);
          if (profile && profile.tenantId === tenant._id && !profile.suspended && profile.activeRole === "driver") {
            return ready("At least one approved driver can go online in the app.");
          }
        }
        return missingCandidate(drivers.length, "Approve a driver, and check that they can sign in.");
      }),
      inspect("stays", "Stays", async () => {
        if (!services.stays) return paused();
        const resorts = await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).take(candidateLimit + 1);
        for (const resort of resorts.slice(0, candidateLimit)) {
          if (!resort.ownerId) continue;
          const owner = await ctx.db.get("profiles", resort.ownerId);
          if (!owner || owner.tenantId !== tenant._id || owner.suspended || !owner.roles.includes("resort")) continue;
          const room = await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first();
          if (room?.tenantId === tenant._id) return ready("At least one stay has an owner and a room to book.");
        }
        return missingCandidate(resorts.length, "No stay can be booked online yet. A stay needs an owner and at least one room.");
      }),
      inspect("restaurants", "Restaurants", async () => {
        if (!services.restaurants) return paused();
        const listing = await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).first();
        return listing ? ready("At least one restaurant is approved.") : setup("Approve the first restaurant, or pause restaurants in Settings.");
      }),
      inspect("guides", "Local guides", async () => {
        if (!services.guides) return paused();
        const guides = await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", tenant._id).eq("status", "approved")).take(candidateLimit + 1);
        return guides.slice(0, candidateLimit).some((guide) => guide.visible && guideListable(guide))
          ? ready("At least one approved guide is shown to tourists.")
          : missingCandidate(guides.length, "Approve a guide, or pause local guides in Settings.");
      }),
      inspect("tours", "Tours", async () => {
        if (!services.tours) return paused();
        const tour = await ctx.db.query("tours").withIndex("by_tenantId", (q) => q.eq("tenantId", tenant._id)).first();
        return tour ? ready("At least one tour can be booked.") : setup("Add a tour in All records, or pause tours in Settings.");
      }),
    ]);
    const wallets = [tenant.qrPayments?.gcash ? "GCash" : null, tenant.qrPayments?.maya ? "Maya" : null].filter((name) => name !== null);
    checks.push(
      { id: "payments", label: "Payments", ...(wallets.length
        ? ready(`Customers pay to Kadao's ${wallets.join(" and ")} QR. Staff confirm each payment.`)
        : setup(`Add Kadao's GCash or Maya QR on the Payments page. ${demoPaymentsEnabled() ? "Until then only pretend payments work." : "Until then nobody can pay."}`)) },
      { id: "legacyEmail", label: "Old email sign-in", ...(EMAIL_SIGN_IN_AVAILABLE
        ? ready("Accounts made before the new sign-in can still use their email.")
        : { status: "paused" as const, detail: "Not in use. The normal sign-in works without it." }) },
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

const placeKey = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();

/** Extra ride places added by hand, by name. */
export const rideCatalogPlaces = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "fares:edit");
    const rows = await ctx.db.query("rideCatalogPlaces").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200);
    return rows.map(({ _id, name, category, location }) => ({ _id, name, category, location: location ?? null })).sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Take a hand-added ride place off the list. Rides already booked keep their own copy of the place. */
export const removeRideCatalogPlace = mutation({
  args: { placeId: v.id("rideCatalogPlaces") },
  returns: v.null(),
  handler: async (ctx, { placeId }) => {
    const me = await requirePermission(ctx, "fares:edit");
    const place = await ctx.db.get("rideCatalogPlaces", placeId);
    if (!place || place.tenantId !== me.tenantId) return null;
    await ctx.db.delete("rideCatalogPlaces", placeId);
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "fares.remove_ride_place", entity: "rideCatalogPlaces", entityId: placeId, detail: place.name });
    return null;
  },
});

/** Add a place tourists can pick for a ride (hotels, restaurants, landmarks). The pin sets the price. */
export const addRideCatalogPlace = mutation({
  args: {
    name: v.string(),
    category: v.union(v.literal("restaurant"), v.literal("hotel"), v.literal("resort"), v.literal("transient"), v.literal("landmark")),
    location: v.optional(v.object({ lat: v.number(), lng: v.number() })),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "fares:edit");
    const name = args.name.replace(/\s+/g, " ").trim();
    const location = args.location;
    // Without a pin the place has no price, so no tourist could ever choose it.
    if (!name || name.length > 120 || !location || !inServiceArea(location.lat, location.lng)) {
      throw new ConvexError({ code: "invalid_ride_place" });
    }
    const existing = await ctx.db.query("rideCatalogPlaces").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200);
    if (existing.length >= 200) throw new ConvexError({ code: "ride_place_limit" });
    if (existing.some((place) => placeKey(place.name) === placeKey(name))) throw new ConvexError({ code: "ride_place_exists" });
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
export { resortPage, resorts, setResortPermit, guidePage, guides, setGuideStatus } from "./adminPartners";
export { reportPage, activeSos, acknowledgeSos, hasUrgentReports, reportDetail, reports, resolveReport } from "./adminReports";
