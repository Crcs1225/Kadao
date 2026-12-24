import { BOLINAO_PILOT, FEE_SETTINGS, type FeeValues } from "@kadao/core";
import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { dispatchAreaFor } from "./lib/bookingRules";
import { ridePlaces } from "./lib/rideRoutes";
import { feeScheduleInForce } from "./lib/tenant";
import { DAY_MS, localDate } from "./lib/time";

it("restricts platform health to super admins and reports setup, pauses, and invalid queues separately", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const args = { onDate: localDate(Date.now()) };
  await expect(t.query(api.admin.platformHealth, args)).rejects.toThrow(/not_signed_in/);
  await expect(admin.query(api.admin.platformHealth, args)).rejects.toThrow(/forbidden/);

  const profile = (await admin.query(api.me.profile, {}))!;
  await t.run(async (ctx) => {
    await ctx.db.patch("profiles", profile._id, { roles: ["admin", "super_admin"], activeRole: "super_admin" });
    for (const driver of await ctx.db.query("drivers").take(25)) {
      await ctx.db.patch("profiles", driver.profileId, { suspended: true });
    }
    for (const resort of await ctx.db.query("resorts").take(25)) {
      await ctx.db.patch("resorts", resort._id, { ownerId: null });
    }
    for (const guide of await ctx.db.query("guides").take(25)) {
      await ctx.db.patch("guides", guide._id, { visible: false });
    }
    const terminal = (await ctx.db.query("terminals").first())!;
    const queue = (await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) =>
      q.eq("terminalId", terminal._id).eq("rotation", "ride")).unique())!;
    await ctx.db.delete("queues", queue._id);
    await ctx.db.patch("tenants", terminal.tenantId, { services: { rides: true, stays: true, restaurants: false, guides: true, tours: true } });
  });

  await expect(admin.query(api.admin.platformHealth, { onDate: "2026-02-31" })).rejects.toThrow(/invalid_date/);
  const result = await admin.query(api.admin.platformHealth, args);
  const statuses = Object.fromEntries(result.checks.map((check) => [check.id, check.status]));
  expect(statuses).toMatchObject({ settings: "ready", rates: "setup", dispatch: "ready", drivers: "setup", stays: "setup", guides: "setup", restaurants: "paused", payments: "setup" });

  await t.run(async (ctx) => {
    for (const row of await ctx.db.query("settingsVersions").take(20)) await ctx.db.delete("settingsVersions", row._id);
    for (const row of await ctx.db.query("fareTables").take(20)) await ctx.db.delete("fareTables", row._id);
    const terminal = (await ctx.db.query("terminals").first())!;
    await ctx.db.delete("terminals", terminal._id);
  });
  const missing = await admin.query(api.admin.platformHealth, args);
  expect(Object.fromEntries(missing.checks.map((check) => [check.id, check.status])))
    .toMatchObject({ settings: "blocked", fees: "setup", rates: "setup", dispatch: "ready", restaurants: "paused" });
});

it("lets a Super Admin recover an empty production configuration without approving a fare draft or setting up a terminal", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const superAdmin = await signInAs(t, "superadmin");
  const onDate = localDate(Date.now());
  await t.run(async (ctx) => {
    for (const version of await ctx.db.query("settingsVersions").take(20)) await ctx.db.delete("settingsVersions", version._id);
    for (const terminal of await ctx.db.query("terminals").take(20)) await ctx.db.delete("terminals", terminal._id);
  });
  const before = await superAdmin.query(api.admin.platformHealth, { onDate });
  expect(before.checks.find(({ id }) => id === "settings")).toMatchObject({ status: "blocked" });
  expect(before.checks.find(({ id }) => id === "rates")).toMatchObject({ status: "setup", detail: expect.stringContaining("Ride prices") });
  // Private charters: no terminal to set up; the dispatch area is created on first use.
  expect(before.checks.find(({ id }) => id === "dispatch")).toMatchObject({ status: "ready", detail: expect.stringContaining("automatically") });
  expect((await superAdmin.query(api.admin.settings, { onDate })).initialSettings).not.toBeNull();
  expect((await admin.query(api.admin.settings, { onDate })).initialSettings).toBeNull();
  expect((await superAdmin.query(api.fees.adminSummary, {})).inForce).toBeNull();
  await expect(superAdmin.query(api.fees.page, {})).rejects.toThrow(/no_settings_in_force/);

  const initialFees = Object.fromEntries(FEE_SETTINGS.map(({ key }) => [key, BOLINAO_PILOT.fees[key]])) as FeeValues;
  const args = { effectiveFrom: onDate, approvalRef: "TODA recorded agreement", values: {}, initial: true };
  const lgu = await signInAs(t, "lgu");
  await expect(admin.mutation(api.admin.createSettingsVersion, args)).rejects.toThrow(/forbidden/);
  await expect(superAdmin.mutation(api.admin.createSettingsVersion, args)).rejects.toThrow(/initial_fees_need_approval/);
  const schedule = await superAdmin.mutation(api.fees.propose, { effectiveFrom: onDate, fees: initialFees, reason: "Initial fees for the pilot" });
  expect((await lgu.query(api.lgu.approvals, {})).fees[0]).toMatchObject({ version: schedule.version, fees: initialFees });
  expect((await superAdmin.query(api.fees.adminSummary, {})).published).toBeNull();
  await superAdmin.mutation(api.fees.approve, { version: schedule.version });
  // Published, but nothing uses it until the settings are: the admin page has to be able to say so.
  expect(await superAdmin.query(api.fees.adminSummary, {})).toMatchObject({ inForce: null, published: { version: schedule.version, effectiveFrom: onDate, fees: initialFees } });
  const tomorrow = localDate(Date.now() + DAY_MS);
  expect(await superAdmin.mutation(api.admin.createSettingsVersion, { ...args, effectiveFrom: tomorrow })).toEqual({ version: 1 });
  await expect(admin.mutation(api.admin.activateInitialSettings, { version: 1 })).rejects.toThrow(/forbidden/);
  await expect(superAdmin.mutation(api.admin.createSettingsVersion, args)).rejects.toThrow(/settings_already_scheduled/);
  await superAdmin.mutation(api.admin.activateInitialSettings, { version: 1 });
  await expect(superAdmin.mutation(api.admin.createSettingsVersion, args)).rejects.toThrow(/initial_settings_already_published/);
  expect((await superAdmin.query(api.fees.page, {})).inForce).toMatchObject({ version: schedule.version, fees: initialFees });

  const laterSchedule = await superAdmin.mutation(api.fees.propose, { effectiveFrom: tomorrow, fees: initialFees, reason: "Scheduled fees" });
  await superAdmin.mutation(api.fees.approve, { version: laterSchedule.version });
  const immediateSchedule = await superAdmin.mutation(api.fees.propose, { effectiveFrom: onDate, fees: initialFees, reason: "Immediate fees" });
  await superAdmin.mutation(api.fees.approve, { version: immediateSchedule.version });
  await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    expect((await feeScheduleInForce(ctx, tenant._id, onDate))?.version).toBe(immediateSchedule.version);
    expect((await feeScheduleInForce(ctx, tenant._id, tomorrow))?.version).toBe(laterSchedule.version);
  });

  await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    // Before the area exists the town center is still a ride place, by the name it will get.
    expect((await ridePlaces(ctx, tenant._id))[0]).toMatchObject({ id: "terminal", name: `${tenant.name} town center` });
    const area = await dispatchAreaFor(ctx, tenant._id);
    expect(area.name).toBe(`${tenant.name} town center`);
    expect(await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) => q.eq("terminalId", area._id)).collect()).toHaveLength(2);
    // Idempotent: a second call reuses the area and its rotations.
    expect((await dispatchAreaFor(ctx, tenant._id))._id).toBe(area._id);
    expect(await ctx.db.query("queues").withIndex("by_terminalId_and_rotation", (q) => q.eq("terminalId", area._id)).collect()).toHaveLength(2);
  });
  expect(await t.query(api.catalog.launchStatus, { tenantSlug: "bolinao" })).not.toHaveProperty("terminalReady");
  const after = await superAdmin.query(api.admin.platformHealth, { onDate });
  expect(Object.fromEntries(after.checks.map(({ id, status }) => [id, status])))
    .toMatchObject({ settings: "ready", fees: "ready", dispatch: "ready", rates: "setup" });
});
