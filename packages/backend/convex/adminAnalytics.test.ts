import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { DAY_MS, localDate } from "./lib/time";

it("limits analytics to admins and returns tenant activity for the requested Manila window", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const lgu = await signInAs(t, "lgu");
  const onDate = localDate(Date.now());
  await expect(lgu.query(api.adminAnalytics.summary, { days: 7, onDate })).rejects.toThrow(/forbidden/);
  await expect(admin.query(api.adminAnalytics.summary, { days: 7, onDate: "2026-02-30" })).rejects.toThrow(/invalid_date/);

  const week = await admin.query(api.adminAnalytics.summary, { days: 7, onDate });
  expect(week.trend).toHaveLength(7);
  expect(week.trend.at(-1)?.date).toBe(onDate);
  expect(week.driverStatus).toMatchObject({ approved: 15, pending: 1 });
  expect(week.guideStatus).toMatchObject({ approved: 2, pending: 1 });
  expect(week.limited).toBe(false);
  expect(week.trend.reduce((total, day) => total + day.rides + day.tours, 0)).toBe(week.bookingCount);

  const month = await admin.query(api.adminAnalytics.summary, { days: 30, onDate });
  expect(month.trend).toHaveLength(30);
  expect(month.trend.slice(-7)).toEqual(week.trend);
});

it("excludes unanswered offers and unpaid cancellations and keeps older open reports in the backlog", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const terminal = (await ctx.db.query("terminals").first())!;
    const driver = (await ctx.db.query("drivers").first())!;
    const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    const base = {
      tenantId: tenant._id, terminalId: terminal._id, touristId: tourist._id, driverId: driver._id,
      kind: "ride" as const, pickup: "Terminal", destinationSlug: "patar", tourId: null,
      quote: { fare: 5000, bookingFee: 1000, deposit: 0, total: 6000, driverShare: 5500, platformShare: 500, fareTableVersion: 1, settingsVersion: 1 },
    };
    const completed = await ctx.db.insert("bookings", { ...base, status: "completed", tripCode: "test-complete" });
    await ctx.db.insert("bookings", { ...base, status: "cancelled", tripCode: "test-unpaid" });
    const paid = await ctx.db.insert("bookings", { ...base, status: "cancelled", tripCode: "test-paid" });
    await ctx.db.insert("payments", {
      tenantId: tenant._id, bookingId: paid, profileId: tourist._id, method: "gcash",
      amount: 1000, creditApplied: 0, reference: "test-paid", status: "paid",
    });
    for (const response of ["accepted", "expired", null] as const) {
      await ctx.db.insert("offers", {
        tenantId: tenant._id, bookingId: completed, driverId: driver._id, rotation: "ride",
        round: 1, expiresAt: Date.now(), response, acceptedByDispatcherId: null,
      });
    }
    await ctx.db.insert("reports", {
      tenantId: tenant._id, bookingId: null, reporterId: tourist._id, driverId: driver._id, category: "unsafe_driving",
      serious: true, text: "Older urgent issue", photoIds: [], status: "open",
    });
  });
  const current = await admin.query(api.adminAnalytics.summary, { days: 7, onDate: localDate(Date.now()) });
  expect(current.acceptance).toBe(100);
  expect(current.completion).toBe(50);
  const future = await admin.query(api.adminAnalytics.summary, { days: 7, onDate: localDate(Date.now() + 40 * DAY_MS) });
  expect(future.safety.open).toBe(0);
  expect(future.backlog).toMatchObject({ open: 1, urgentOpen: 1 });
});

it("keeps filtering across cursor pages after an empty page", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const args = { search: "driver16" };
  const first = await admin.query(api.adminDrivers.driverPage, { ...args, paginationOpts: { cursor: null, numItems: 1 } });
  expect(first.page).toEqual([]);
  expect(first.isDone).toBe(false);
  const rest = await admin.query(api.adminDrivers.driverPage, { ...args, paginationOpts: { cursor: first.continueCursor, numItems: 50 } });
  expect(rest.page.map((row) => row.username)).toEqual(["driver16"]);
  expect(rest.isDone).toBe(true);
});

it("restricts mobile monitoring to admin roles and validates the chart window", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const superAdmin = await signInAs(t, "superadmin");
  const tourist = await signInAs(t, "tourist");
  const onDate = localDate(Date.now());

  await expect(tourist.query(api.adminAnalytics.mobileOverview, { onDate })).rejects.toThrow(/forbidden/);
  await expect(admin.query(api.adminAnalytics.mobileOverview, { onDate: "2026-02-30" })).rejects.toThrow(/invalid_date/);
  const overview = await admin.query(api.adminAnalytics.mobileOverview, { onDate });
  expect(overview.trend).toHaveLength(7);
  expect(overview.trend.at(-1)?.date).toBe(onDate);
  expect(overview.queue.drivers).toBe(1);
  expect(await superAdmin.query(api.adminAnalytics.mobileOverview, { onDate })).toEqual(overview);
});
