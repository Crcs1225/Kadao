import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

async function salesFixture() {
  const t = await seededBackend();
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
    const pay = async (bookingId: (typeof completed), method: "gcash" | "maya" | "credit" | "resort", amount: number, creditApplied: number, status: "paid" | "failed" = "paid") =>
      ctx.db.insert("payments", { tenantId: tenant._id, bookingId, profileId: tourist._id, method, amount, creditApplied, reference: `REF-${method}-${amount}-${status}`, status });

    const completed = await ctx.db.insert("bookings", { ...base, status: "completed", tripCode: "S-1" });
    await pay(completed, "gcash", 1000, 0);
    const refunded = await ctx.db.insert("bookings", { ...base, status: "cancelled", tripCode: "S-2" });
    await pay(refunded, "maya", 400, 600);
    const open = await ctx.db.insert("bookings", { ...base, status: "accepted", tripCode: "S-3" });
    await pay(open, "credit", 0, 1000);
    const failed = await ctx.db.insert("bookings", { ...base, status: "pending_payment", tripCode: "S-4", driverId: null });
    await pay(failed, "gcash", 1000, 0, "failed");
  });
  return t;
}

it("shows sales to admins and super admins only", async () => {
  const t = await salesFixture();
  const onDate = localDate(Date.now());
  for (const who of ["lgu", "dispatcher", "tourist"]) {
    const as = await signInAs(t, who);
    await expect(as.query(api.sales.summary, { days: 7, onDate })).rejects.toThrow(/forbidden/);
  }
  const superAdmin = await signInAs(t, "superadmin");
  await expect(superAdmin.query(api.sales.summary, { days: 7, onDate })).resolves.toBeTruthy();
  const admin = await signInAs(t, "admin");
  await expect(admin.query(api.sales.summary, { days: 7, onDate: "2026-02-30" })).rejects.toThrow(/invalid_date/);
});

it("totals fees, refunds and revenue from paid bookings, ignoring failed payments", async () => {
  const t = await salesFixture();
  const admin = await signInAs(t, "admin");
  const s = await admin.query(api.sales.summary, { days: 1, onDate: localDate(Date.now()) });
  expect(s.totals).toMatchObject({
    paidBookings: 3,
    feesCharged: 3000,
    refundedToCredit: 1000,
    netFees: 2000,
    pendingFees: 1000,
    platformRevenue: 500,
    driverFeeShare: 500,
    collectedOnline: 1400,
    paidWithCredit: 1600,
    cashToDrivers: 5000,
  });
  expect(s.trend).toEqual([{ date: localDate(Date.now()), netFees: 2000, platformRevenue: 500, bookings: 3 }]);
  expect(s.top[0]).toMatchObject({ label: "patar", bookings: 3, netFees: 2000 });
});

it("lists transactions with method, status and search filters", async () => {
  const t = await salesFixture();
  const admin = await signInAs(t, "admin");
  const page = (args: object) => admin.query(api.sales.transactions, { paginationOpts: { numItems: 50, cursor: null }, ...args });

  const all = await page({});
  expect(all.page).toHaveLength(4);
  expect(all.page.find((r) => r.method === "maya")).toMatchObject({ state: "refunded", fee: 1000, revenue: 0, customer: "Marc" });
  expect(all.page.find((r) => r.status === "paid" && r.method === "gcash")).toMatchObject({ state: "earned", revenue: 500 });
  expect((await page({ status: "failed" })).page.map((r) => r.state)).toEqual(["failed"]);
  expect((await page({ method: "credit" })).page).toHaveLength(1);
  expect((await page({ search: "refunded" })).page).toHaveLength(1);
  expect((await page({ search: "nobody" })).page).toHaveLength(0);
  expect(all.page.every((r) => r.reference.length <= 7)).toBe(true);

  const exported = await admin.query(api.sales.exportTransactions, { status: "paid" });
  expect(exported.rows).toHaveLength(3);
});
