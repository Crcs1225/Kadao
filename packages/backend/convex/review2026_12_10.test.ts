import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

/** Regressions from the review of 2026-12-10 (R-15). */

const ACCOUNT = { method: "gcash" as const, accountName: "Ricardo Del Mar", accountNumber: "09171234567" };
const profileOf = (t: TestBackend, username: string) => t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!);

describe("reporting a driver who never came", () => {
  it("works after the tourist gave up and cancelled, and names the driver who let them down", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    await driver.mutation(api.dispatch.goOnline, {});
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
    expect((await tourist.query(api.bookings.get, { bookingId })).canReport).toBe(false);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const offer = (await driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) })).offer!;
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
    const driverId = (await t.run((ctx) => ctx.db.get("bookings", bookingId)))!.driverId!;
    await t.run((ctx) => ctx.db.patch("bookings", bookingId, { assignedAt: Date.now() - 3 * 3_600_000 }));
    await tourist.mutation(api.bookings.giveUpOnDriver, { bookingId, action: "cancel" });
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "cancelled", driver: null, canReport: true });
    await tourist.mutation(api.safety.createReport, { bookingId, category: "driver_no_show", text: "", photoId: null });
    expect((await t.run((ctx) => ctx.db.query("reports").first()))!.driverId).toBe(driverId);
    // Another kind of problem on the same ride can still be reported (decided 2026-12-25).
    expect((await tourist.query(api.bookings.get, { bookingId })).canReport).toBe(true);
    await expect(tourist.mutation(api.safety.createReport, { bookingId, category: "driver_no_show", text: "", photoId: null })).rejects.toThrow(/already_reported/);
  });
});

describe("payout accounts in the data console", () => {
  it("are hidden, not searchable, and each reveal is logged", async () => {
    const t = await seededBackend();
    await (await signInAs(t, "driver01")).mutation(api.driverSettlements.setMyPayoutAccount, ACCOUNT);
    const superAdmin = await signInAs(t, "superadmin");
    const browse = (search?: string) => superAdmin.query(api.data.browse, { table: "drivers", page: 0, pageSize: 50, ...(search ? { search } : {}) });
    expect(JSON.stringify(await browse())).not.toContain(ACCOUNT.accountNumber);
    expect((await browse(ACCOUNT.accountNumber)).total).toBe(0);
    const row = (await browse()).rows.find((r) => r._hidden.includes("payoutAccount"))!;
    expect((await superAdmin.mutation(api.data.reveal, { table: "drivers", id: row._id, field: "payoutAccount" })).value).toEqual(ACCOUNT);
    expect(await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).some((a) => a.action === "data.reveal" && a.detail === "payoutAccount"))).toBe(true);
  });
});

describe("staff cannot handle their own money", () => {
  it("an admin who also drives cannot record their own pay", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "admin");
    const driverId = await t.run(async (ctx) => {
      const d = (await ctx.db.query("drivers").first())!;
      await ctx.db.patch("drivers", d._id, { profileId: me._id });
      return d._id;
    });
    await expect(admin.mutation(api.driverSettlements.record, { driverId, amount: 100, method: "cash", reference: "MINE-1" })).rejects.toThrow(/own_payment/);
  });

  it("an admin cannot confirm a QR payment they sent as a customer", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const tourist = await signInAs(t, "tourist");
    const me = await profileOf(t, "admin");
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
    const paymentId: Id<"manualPayments"> = await t.run((ctx) => ctx.db.insert("manualPayments", { tenantId: me.tenantId, profileId: me._id, subject: { kind: "booking", id: bookingId }, method: "gcash", amount: 1000, reference: "SELF12345", status: "submitted" }));
    await expect(admin.mutation(api.manualPayments.confirm, { paymentId })).rejects.toThrow(/own_payment/);
  });
});

describe("driver papers and rides booked ahead", () => {
  it("a ride is not offered to a driver whose license lapses before the ride", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const admin = await signInAs(t, "admin");
    const me = await profileOf(t, "driver01");
    const driverId = await t.run(async (ctx) => {
      for (const d of await ctx.db.query("drivers").collect()) if (d.profileId !== me._id) await ctx.db.patch("drivers", d._id, { status: "suspended" });
      return (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).unique())!._id;
    });
    const day = (n: number) => localDate(Date.now() + n * 86_400_000);
    const ride = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
    const driver = await signInAs(t, "driver01");
    const offered = async (expiresIn: number) => {
      await admin.mutation(api.adminDrivers.setDriverPapers, { driverId, licenseExpiresOn: day(expiresIn), registrationExpiresOn: day(300) });
      const q = await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...ride });
      if (!q || "unavailable" in q) throw new Error("no quote");
      const bookingId = await tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt: Date.now() + 10 * 86_400_000, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
      await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
      return (await driver.query(api.dispatch.driverHome, { onDate: day(0) })).offer?.bookingId === bookingId;
    };
    expect(await offered(5)).toBe(false);
    expect(await offered(60)).toBe(true);
  });
});

describe("emergency numbers", () => {
  it("always include 911, also in a town that saved none", async () => {
    const t = await seededBackend();
    const numbers = () => t.query(api.catalog.emergencyNumbers, { tenantSlug: "bolinao" });
    expect((await numbers()).filter((n) => n.number === "911")).toHaveLength(1);
    await t.run(async (ctx) => { await ctx.db.patch("tenants", (await ctx.db.query("tenants").first())!._id, { emergencyNumbers: [] }); });
    expect(await numbers()).toEqual([{ label: "National emergency", number: "911", verified: true }]);
  });
});
