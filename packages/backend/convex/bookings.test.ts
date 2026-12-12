import { sessionIdentity } from "@convex-dev/auth/test";
import { pesos } from "@kadao/core";
import { describe, expect, it, vi } from "vitest";

import { api, internal } from "./_generated/api";
import { DAY_MS, localDate } from "./lib/time";
import { seededBackend, signInAs, signUpTourist } from "../test/helpers";

describe("D-02 sign-in and profiles", () => {
  it("TC-D-02-01 a demo driver signs in and gets the seeded driver profile", async () => {
    const t = await seededBackend();
    const driver = await signInAs(t, "driver01");
    const me = await driver.query(api.me.profile, {});
    expect(me).toMatchObject({ username: "driver01", activeRole: "driver", name: "Ricardo Del Mar" });
  });

  it("a self-made username account gets no profile: tourists sign up by email", async () => {
    const t = await seededBackend();
    const r = await t.mutation(internal.auth.provisionUsernameAccount, { username: "newvisitor", password: "Sunset-at-Patar-42" });
    if (r.status !== "complete") throw new Error(JSON.stringify(r.userError));
    const guest = t.withIdentity(sessionIdentity(r.tokens));
    await expect(guest.mutation(api.me.ensureProfile, {})).rejects.toThrow(/username_signup_closed/);
    expect(await guest.query(api.me.profile, {})).toBeNull();
  });

  it("signed-out callers get null profile and cannot book", async () => {
    const t = await seededBackend();
    expect(await t.query(api.me.profile, {})).toBeNull();
    await expect(t.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null })).rejects.toThrow();
  });

  it("a user cannot switch to a role they do not hold", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(tourist.mutation(api.me.switchRole, { role: "admin" })).rejects.toThrow(/role_not_held/);
  });
});

describe("D-03 ride booking", () => {
  it("quotes a next-day ride for its pickup date and dispatches only when due", async () => {
    vi.useFakeTimers();
    try {
      const t = await seededBackend();
      const tourist = await signInAs(t, "tourist");
      const driver = await signInAs(t, "driver01");
      const pickupAt = Date.now() + DAY_MS;
      await t.run(async (ctx) => {
        const fareTable = (await ctx.db.query("fareTables").first())!;
        await ctx.db.insert("fareTables", {
          tenantId: fareTable.tenantId, version: 2, effectiveFrom: localDate(pickupAt), lguApprovalRef: "DEMO-TOMORROW",
          entries: fareTable.entries.map((entry) => ({ ...entry, fare: pesos(75) })),
        });
      });
      await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
      const bookingId = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt });
      await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "maya" });
      await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
      const offers = () => t.run(async (ctx) => ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).take(2));

      expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ pickupAt, dispatchScheduled: true, quote: { fare: pesos(75), fareTableVersion: 2 } });
      expect(await offers()).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(DAY_MS);
      await t.finishInProgressScheduledFunctions();
      const [offer] = await offers();
      expect(offer).toBeDefined();
      expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ pickupAt, dispatchScheduled: false });
      await driver.mutation(api.dispatch.respond, { offerId: offer!._id, accept: true });
      expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({
        status: "accepted", driver: { name: "Ricardo Del Mar", demoPortrait: true, photoUrl: null },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("a scheduled ride is started only by its own job, with one 'Finding your driver' notice", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bookingId = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: Date.now() + 60 * 60 * 1000 });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });

    // Pickup time has passed, but the scheduled job has not run yet when a driver checks in.
    await t.run((ctx) => ctx.db.patch("bookings", bookingId, { pickupAt: Date.now() - 1000 }));
    const driver = await signInAs(t, "driver01");
    await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" });
    const home = () => driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) });
    expect((await home()).offer).toBeNull();

    await t.mutation(internal.bookings.dispatchScheduledRide, { bookingId });
    expect((await home()).offer?.bookingId).toBe(bookingId);
    const titles = (await tourist.query(api.notifications.mine, {})).map((n: { title: string }) => n.title);
    expect(titles.filter((title: string) => title === "Finding your driver")).toHaveLength(1);
  });

  it("counts old unpaid bookings past a tourist's latest completed or cancelled rows", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const args = { destinationSlug: "patar", pickup: "Terminal", pickupAt: null };
    const bookingId = await tourist.mutation(api.bookings.createRide, args);
    await tourist.mutation(api.bookings.createRide, args);
    await tourist.mutation(api.bookings.createRide, args);
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...booking } = (await ctx.db.get("bookings", bookingId))!;
      for (let n = 0; n < 21; n++) {
        await ctx.db.insert("bookings", { ...booking, status: "cancelled", tripCode: `TEST-${n}` });
      }
    });
    await expect(tourist.mutation(api.bookings.createRide, args)).rejects.toThrow(/too_many_unpaid/);
  });

  it("includes more than a thousand legacy ledger entries and checkpoints the next debit", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await t.run(async (ctx) => {
      const profile = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
      const entry = { tenantId: profile.tenantId, profileId: profile._id, kind: "credit_promo" as const, amount: 1 };
      for (let n = 0; n < 1000; n++) await ctx.db.insert("ledgerEntries", { ...entry, ref: `legacy-${n}` });
      await ctx.db.insert("ledgerEntries", { ...entry, amount: pesos(2), ref: "past-old-limit" });
    });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(pesos(12));
    const bookingId = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" })).toMatchObject({ charged: 0, creditApplied: pesos(10) });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(pesos(2));
  });

  it("TC-D-03-01 server quote: ₱50 fare + ₱10 fee = ₱60", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const id = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Poblacion TODA Terminal", pickupAt: null });
    const b = await tourist.query(api.bookings.get, { bookingId: id });
    expect(b).toMatchObject({ status: "pending_payment", destinationName: "Patar Beach" });
    expect(b.quote).toMatchObject({ fare: pesos(50), bookingFee: pesos(10), total: pesos(60) });
    expect(b.tripCode).toMatch(/^BLN-[A-Z2-9]{4}$/);
  });

  it("TC-D-03-02 a failed mock payment leaves the booking pending", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const id = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash", simulateFailure: true })).toEqual({ status: "failed" });
    expect((await tourist.query(api.bookings.get, { bookingId: id })).status).toBe("pending_payment");
  });

  it("paying the fee moves the booking to offering and charges only the fee", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const id = await tourist.mutation(api.bookings.createRide, { destinationSlug: "falls", pickup: "Terminal", pickupAt: null });
    const paid = await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "maya" });
    expect(paid).toMatchObject({ status: "paid", charged: pesos(10), creditApplied: 0 });
    expect((await tourist.query(api.bookings.get, { bookingId: id })).status).toBe("offering");
  });

  it("TC-D-12-02 cancelling credits the fee, and the credit pays the next booking fee", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const first = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    expect(await tourist.query(api.bookings.get, { bookingId: first })).toMatchObject({ status: "pending_payment" });

    const checkout = { bookingId: first, method: "gcash" as const, idempotencyKey: "ride-checkout-retry" };
    const paid = await tourist.mutation(api.bookings.payBookingFee, checkout);
    expect(paid).toMatchObject({ status: "paid", charged: pesos(10), creditApplied: 0 });
    expect(await tourist.mutation(api.bookings.payBookingFee, checkout)).toEqual(paid);
    const payments = await t.run((ctx) => ctx.db.query("payments")
      .withIndex("by_bookingId", (q) => q.eq("bookingId", first)).take(2));
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ status: "paid", method: "gcash", amount: pesos(10) });
    expect(await tourist.query(api.bookings.get, { bookingId: first })).toMatchObject({ status: "offering" });

    expect(await tourist.mutation(api.bookings.cancel, { bookingId: first })).toEqual({ credited: pesos(10) });
    expect(await tourist.query(api.bookings.get, { bookingId: first })).toMatchObject({ status: "cancelled" });
    await expect(tourist.mutation(api.bookings.cancel, { bookingId: first })).rejects.toThrow(/cannot_cancel/);
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(pesos(10));

    const second = await tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId: second, method: "gcash" })).toMatchObject({ charged: 0, creditApplied: pesos(10) });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
  });

  it("TC-D-01-01 a tourist cannot read another tourist's booking", async () => {
    const t = await seededBackend();
    const alice = await signInAs(t, "tourist");
    const bob = await signUpTourist(t, "bob@example.com");
    const id = await alice.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    await expect(bob.query(api.bookings.get, { bookingId: id })).rejects.toThrow(/booking_not_found/);
    expect(await bob.query(api.bookings.mine, {})).toHaveLength(0);
  });

  it("rejects a recently elapsed pickup for both rides and tours", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const [tour] = await tourist.query(api.catalog.tours, { tenantSlug: "bolinao" });
    const pickup = { pickup: "Terminal", pickupAt: Date.now() - 30_000 };
    await expect(tourist.mutation(api.bookings.createRide, { ...pickup, destinationSlug: "patar" })).rejects.toThrow(/advance_booking_unavailable/);
    await expect(tourist.mutation(api.tours.book, { ...pickup, tourId: tour!._id })).rejects.toThrow(/advance_booking_unavailable/);
  });

  it("TC-P1-05-05 advance booking (3 days ahead) is rejected in the pilot", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await expect(
      tourist.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: Date.now() + 3 * 24 * 3600 * 1000 }),
    ).rejects.toThrow(/advance_booking_unavailable/);
  });

  it("a driver cannot create tourist bookings", async () => {
    const t = await seededBackend();
    const driver = await signInAs(t, "driver02");
    await expect(driver.mutation(api.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null })).rejects.toThrow(/forbidden/);
  });
});
