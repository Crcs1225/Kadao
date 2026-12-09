import { driverFeeShareOf } from "@kadao/core";
import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api, internal } from "./_generated/api";

const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

const WEEK = 7 * 24 * 3600 * 1000;

/** A paid ride driver01 accepted and finished `finishedAgo` ms ago. */
async function finishedRide(t: Awaited<ReturnType<typeof seededBackend>>, finishedAgo: number, destinationSlug = "patar") {
  const tourist = await signInAs(t, "tourist");
  const driver = await signInAs(t, "driver01");
  await driver.mutation(api.dispatch.goOnline, {});
  const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug, pickup: "Hotel lobby", pickupAt: null });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
  await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
  // The trip is done (the full start/end flow is covered elsewhere).
  return await t.run(async (ctx) => {
    await ctx.db.patch("bookings", bookingId, { status: "completed", finishedAt: Date.now() - finishedAgo });
    return (await ctx.db.get("bookings", bookingId))!;
  });
}

describe("driver weekly pay (P1-16)", () => {
  it("pays finished weeks once with a reference to the driver's own account, and the driver is told", async () => {
    const t = await seededBackend();
    const booking = await finishedRide(t, WEEK + 60_000);
    const driver = await signInAs(t, "driver01");
    const share = driverFeeShareOf(booking.quote);
    expect(share).toBeGreaterThan(0);

    const admin = await signInAs(t, "admin");
    const list = await admin.query(api.driverSettlements.payday, { onDate: today() });
    expect(list.drivers.find((r) => r.driverId === booking.driverId)).toMatchObject({ due: share, dueTrips: 1, upcoming: 0, settled: 0, account: null });
    expect(list.totals).toMatchObject({ due: share, earned: share });
    expect(await driver.query(api.driverSettlements.mine, { onDate: today() })).toMatchObject({ due: share, dueTrips: 1, history: [], lines: [{ bookingId: booking._id, state: "due", amount: share }] });

    // GCash needs the driver's own GCash account.
    const pay = { driverId: booking.driverId!, amount: share, method: "gcash" as const, reference: "GC-123456" };
    await expect(admin.mutation(api.driverSettlements.record, pay)).rejects.toThrow(/no_payout_account/);
    await driver.mutation(api.driverSettlements.setMyPayoutAccount, { method: "gcash", accountName: "Ricardo Del Mar", accountNumber: "0917 123 4567" });
    expect((await driver.query(api.driverSettlements.mine, { onDate: today() }))!.account).toEqual({ method: "gcash", accountName: "Ricardo Del Mar", accountNumber: "••••4567" });
    await expect(admin.mutation(api.driverSettlements.record, { ...pay, amount: share + 1 })).rejects.toThrow(/settlement_amount_changed/);
    await admin.mutation(api.driverSettlements.record, pay);
    expect(await driver.query(api.driverSettlements.mine, { onDate: today() })).toMatchObject({ due: 0, settled: share, history: [{ amount: share, trips: 1, reference: "GC-123456" }], lines: [{ state: "paid" }] });
    // TC-P1-16-02: a paid trip is never in another payout.
    await expect(admin.mutation(api.driverSettlements.record, { ...pay, method: "cash", amount: share, reference: "again" })).rejects.toThrow(/nothing_to_settle/);
    const saved = await t.run(async (ctx) => (await ctx.db.query("driverSettlements").collect())[0]!);
    expect(saved).toMatchObject({ account: { method: "gcash", accountNumber: "09171234567" }, through: expect.any(Number) });
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.some((n) => n.title === "Weekly pay sent")).toBe(true);
    await expect(driver.mutation(api.driverSettlements.record, { ...pay, method: "cash", reference: "self" })).rejects.toThrow(/forbidden/);
  });

  it("keeps this week's trips for next payday", async () => {
    const t = await seededBackend();
    const booking = await finishedRide(t, 0);
    const admin = await signInAs(t, "admin");
    const share = driverFeeShareOf(booking.quote);
    const row = (await admin.query(api.driverSettlements.payday, { onDate: today() })).drivers.find((r) => r.driverId === booking.driverId)!;
    expect(row).toMatchObject({ due: 0, upcoming: share, upcomingTrips: 1 });
    await expect(admin.mutation(api.driverSettlements.record, { driverId: booking.driverId!, amount: share, method: "cash", reference: "CASH-01" })).rejects.toThrow(/nothing_to_settle/);
    const driver = await signInAs(t, "driver01");
    expect((await driver.query(api.driverSettlements.mine, { onDate: today() }))!.lines[0]).toMatchObject({ state: "next_week" });
  });

  it("holds payouts 48 hours after the driver changes the account, and tells the admins", async () => {
    const t = await seededBackend();
    const booking = await finishedRide(t, WEEK + 60_000);
    const driver = await signInAs(t, "driver01");
    const admin = await signInAs(t, "admin");
    const share = driverFeeShareOf(booking.quote);
    await expect(driver.mutation(api.driverSettlements.setMyPayoutAccount, { method: "maya", accountName: "R", accountNumber: "12" })).rejects.toThrow(/invalid_payout/);
    await driver.mutation(api.driverSettlements.setMyPayoutAccount, { method: "gcash", accountName: "Ricardo Del Mar", accountNumber: "09171234567" });
    await driver.mutation(api.driverSettlements.setMyPayoutAccount, { method: "maya", accountName: "Ricardo Del Mar", accountNumber: "09998887777" });
    const pay = { driverId: booking.driverId!, amount: share, method: "maya" as const, reference: "MY-778899" };
    await expect(admin.mutation(api.driverSettlements.record, pay)).rejects.toThrow(/payout_account_on_hold/);
    const notes = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    expect(notes).toEqual(expect.arrayContaining(["Driver payout account changed", "Payout account changed"]));
    // Cash in person is still possible while the account is on hold.
    await admin.mutation(api.driverSettlements.record, { ...pay, method: "cash", reference: "CASH-01" });
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.driverSettlements.setMyPayoutAccount, { method: "gcash", accountName: "Marc", accountNumber: "09171234567" })).rejects.toThrow(/forbidden/);
  });
});

describe("promo credit", () => {
  it("an admin adds capped, audited credit to a tourist, who is told", async () => {
    const t = await seededBackend();
    await signUpTourist(t, "promo.guest@example.com");
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.refunds.issuePromoCredit, { account: "promo.guest@example.com", amount: 200_000, reason: "Too much" })).rejects.toThrow(/invalid_amount/);
    await admin.mutation(api.refunds.issuePromoCredit, { account: "Promo.Guest@example.com", amount: 5000, reason: "Sorry for the late driver" });
    const guest = await t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "promo.guest@example.com")).unique())!);
    const ledger = await t.run((ctx) => ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", guest._id)).collect());
    expect(ledger).toEqual([expect.objectContaining({ kind: "credit_promo", amount: 5000 })]);
    const log = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).map((x) => x.action));
    expect(log).toContain("credit.promo");
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.refunds.issuePromoCredit, { account: "promo.guest@example.com", amount: 5000, reason: "Free money" })).rejects.toThrow(/forbidden/);
  });
});
