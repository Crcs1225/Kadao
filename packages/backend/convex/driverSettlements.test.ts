import { driverFeeShareOf } from "@kadao/core";
import { describe, expect, it } from "vitest";

import { seededBackend, signInAs, signUpTourist } from "../test/helpers";
import { api, internal } from "./_generated/api";

const TERMINAL = "BLN-T1";
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

describe("drivers' booking-fee share", () => {
  it("is owed on completed trips, settled once with a reference, and the driver is told", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await signInAs(t, "driver01");
    await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    const offer = (await driver.query(api.dispatch.driverHome, { onDate: today() })).offer!;
    await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
    // The trip is done (the full start/end flow is covered elsewhere).
    const booking = await t.run(async (ctx) => {
      await ctx.db.patch("bookings", bookingId, { status: "completed" });
      return (await ctx.db.get("bookings", bookingId))!;
    });
    const share = driverFeeShareOf(booking.quote);
    expect(share).toBeGreaterThan(0);

    const admin = await signInAs(t, "admin");
    const row = (await admin.query(api.driverSettlements.overview, {})).find((r) => r.driverId === booking.driverId)!;
    expect(row).toMatchObject({ owed: share, trips: 1, settled: 0 });
    expect(await driver.query(api.driverSettlements.mine, {})).toMatchObject({ owed: share, trips: 1, history: [] });

    await expect(admin.mutation(api.driverSettlements.record, { driverId: booking.driverId!, amount: share + 1, method: "gcash", reference: "GC-123456" })).rejects.toThrow(/settlement_amount_changed/);
    await admin.mutation(api.driverSettlements.record, { driverId: booking.driverId!, amount: share, method: "gcash", reference: "GC-123456" });
    expect(await driver.query(api.driverSettlements.mine, {})).toMatchObject({ owed: 0, trips: 0, history: [{ amount: share, trips: 1, reference: "GC-123456" }] });
    await expect(admin.mutation(api.driverSettlements.record, { driverId: booking.driverId!, amount: 0, method: "cash", reference: "again" })).rejects.toThrow(/nothing_to_settle/);
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notes.some((n) => n.title === "Booking-fee share paid")).toBe(true);
    await expect(driver.mutation(api.driverSettlements.record, { driverId: booking.driverId!, amount: share, method: "cash", reference: "self" })).rejects.toThrow(/forbidden/);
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
