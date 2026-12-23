import { DEFAULT_RATE_CARD, pesos } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

/** Regressions from the full audit of 2026-12-10 (docs/test-reports/2026-12-10-audit.md). */

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).buffer;
const PAGE = { numItems: 20, cursor: null };
type Client = Awaited<ReturnType<typeof signInAs>>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const at = (now: number) => vi.useFakeTimers({ now, toFake: ["Date"] });
const profileOf = (t: TestBackend, username: string) => t.run(async (ctx) => (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!);
const titlesOf = (t: TestBackend, username: string) => t.run(async (ctx) => {
  const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique())!;
  return (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).collect()).map((n) => n.title);
});

/** Production: no demo charges, Kadao's GCash QR set up. Everyone needed signs in first. */
async function qrTown(...extra: string[]) {
  const t = await seededBackend();
  const superAdmin = await signInAs(t, "superadmin");
  await superAdmin.mutation(api.rideRates.publish, { card: DEFAULT_RATE_CARD, expectedVersion: 0 });
  const qrId = await superAdmin.action(api.media.upload, { purpose: "payment_qr", mime: "image/png", bytes: PNG });
  await superAdmin.mutation(api.manualPayments.setAccount, { method: "gcash", qrId, accountName: "Kadao Travel", accountNumber: "0917 123 4567" });
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const others: Record<string, Client> = {};
  for (const name of extra) others[name] = await signInAs(t, name);
  vi.stubEnv("DEMO_MODE", undefined);
  return { t, superAdmin, tourist, admin, others };
}

async function bookCharter(c: Client, pickupAt = Date.now() + 3 * HOUR) {
  const input = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
  const q = await c.query(api.rideRates.quote, { tenantSlug: "bolinao", ...input });
  if (!q || "unavailable" in q) throw new Error("no quote");
  return await c.mutation(api.bookings.createCharter, { ...input, pickupAt, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
}

/** Only these demo drivers are approved, so who gets a booked ride is known. */
async function onlyDrivers(t: TestBackend, ...usernames: string[]) {
  await t.run(async (ctx) => {
    for (const d of await ctx.db.query("drivers").collect()) {
      const p = await ctx.db.get("profiles", d.profileId);
      if (p && usernames.includes(p.username)) await ctx.db.patch("drivers", d._id, { status: "approved", vehicle: "tricycle" });
      else if (d.status === "approved") await ctx.db.patch("drivers", d._id, { status: "pending" });
    }
  });
}

async function acceptOffer(driver: Client) {
  const offer = (await driver.query(api.dispatch.driverHome, { onDate: localDate(Date.now()) })).offer!;
  await driver.mutation(api.dispatch.respond, { offerId: offer.offerId, accept: true });
}

/** A charter paid (demo) and accepted by driver01. */
async function acceptedCharter(pickupIn = 3 * HOUR, drivers = ["driver01"]) {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  await onlyDrivers(t, ...drivers);
  const driver = await signInAs(t, "driver01");
  const pickupAt = Date.now() + pickupIn;
  const bookingId = await bookCharter(tourist, pickupAt);
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  await t.run(async (ctx) => {
    // Whoever was asked first, the offer is driver01's.
    const offer = (await ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).order("desc").first())!;
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "driver01")).unique())!;
    const d = (await ctx.db.query("drivers").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).unique())!;
    await ctx.db.patch("offers", offer._id, { driverId: d._id });
  });
  await acceptOffer(driver);
  return { t, tourist, driver, bookingId, pickupAt };
}

const bookingOf = (t: TestBackend, id: Id<"bookings">) => t.run(async (ctx) => (await ctx.db.get("bookings", id))!);

async function resortRoom(t: TestBackend) {
  const p = await profileOf(t, "resort");
  return await t.run(async (ctx) => {
    const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
    return { resortId: resort._id, roomId: (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id };
  });
}

async function confirmedStay(t: TestBackend, tourist: Client, owner: Client, from = 3) {
  const stayId = await tourist.mutation(api.resorts.request, { ...(await resortRoom(t)), checkIn: localDate(Date.now() + from * DAY), checkOut: localDate(Date.now() + (from + 1) * DAY) });
  await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
  return stayId;
}

describe("paying for a booked ride too late", () => {
  it("a ride can be paid only while there is time to find a driver", async () => {
    const { tourist } = await qrTown();
    const pickupAt = Date.now() + 3 * HOUR;
    const bookingId = await bookCharter(tourist, pickupAt);
    at(pickupAt - 59 * MIN);
    await expect(tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: bookingId }, method: "gcash", reference: "5550001111" })).rejects.toThrow(/booking_expired/);
  });

  it("a QR payment confirmed after the pickup time is given back instead of sending a driver", async () => {
    const { t, tourist, admin } = await qrTown();
    const pickupAt = Date.now() + 3 * HOUR;
    const bookingId = await bookCharter(tourist, pickupAt);
    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: bookingId }, method: "gcash", reference: "5550002222" });
    at(pickupAt + 4 * HOUR);
    await admin.mutation(api.manualPayments.confirm, { paymentId });
    const b = await bookingOf(t, bookingId);
    expect(b.status).toBe("cancelled");
    expect((await t.run((ctx) => ctx.db.query("offers").withIndex("by_bookingId", (q) => q.eq("bookingId", bookingId)).collect())).length).toBe(0);
    const waiting = await admin.query(api.refundTransfers.page, { status: "waiting", paginationOpts: PAGE });
    expect(waiting.page).toMatchObject([{ amount: b.quote.total, method: "gcash", paidReference: "QR-GCASH-5550002222" }]);
  });

  it("unpaid bookings that can no longer be paid are closed on their own", async () => {
    const { t, tourist } = await qrTown();
    const pickupAt = Date.now() + 3 * HOUR;
    const dead = await bookCharter(tourist, pickupAt);
    const paid = await bookCharter(tourist, pickupAt);
    await tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: paid }, method: "gcash", reference: "5550003333" });
    at(pickupAt);
    await t.mutation(internal.maintenance.expireUnpaid, {});
    expect((await bookingOf(t, dead)).status).toBe("cancelled");
    expect((await bookingOf(t, paid)).status).toBe("pending_payment");
  });
});

describe("QR money that must go back to the customer", () => {
  it("a cancelled ride's refund is a task for staff until someone sends it with a reference", async () => {
    const { t, tourist, admin } = await qrTown();
    const bookingId = await bookCharter(tourist, Date.now() + 3 * DAY);
    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: bookingId }, method: "gcash", reference: "5550004444" });
    await admin.mutation(api.manualPayments.confirm, { paymentId });
    await tourist.mutation(api.bookings.cancel, { bookingId });

    const [row] = (await admin.query(api.refundTransfers.page, { status: "waiting", paginationOpts: PAGE })).page;
    const total = (await bookingOf(t, bookingId)).quote.total;
    expect(row).toMatchObject({ amount: total, method: "gcash", paidReference: "QR-GCASH-5550004444" });
    expect(await titlesOf(t, "admin")).toContain("Refund to send");
    expect(await tourist.query(api.refundTransfers.mine, {})).toMatchObject([{ amount: total, status: "waiting" }]);
    await expect(tourist.mutation(api.refundTransfers.send, { transferId: row!._id, reference: "GC-1" })).rejects.toThrow(/forbidden/);
    await expect(admin.mutation(api.refundTransfers.send, { transferId: row!._id, reference: " " })).rejects.toThrow(/invalid_reference/);
    await admin.mutation(api.refundTransfers.send, { transferId: row!._id, reference: "GC-REFUND-1" });
    await expect(admin.mutation(api.refundTransfers.send, { transferId: row!._id, reference: "GC-REFUND-2" })).rejects.toThrow(/refund_not_open/);
    expect(await tourist.query(api.refundTransfers.mine, {})).toMatchObject([{ status: "sent", reference: "GC-REFUND-1" }]);
    expect(await titlesOf(t, "tourist")).toContain("Refund sent");
  });

  it("a stay deposit approved for refund is also a task; simulated demo payments are not", async () => {
    const { t, tourist, admin, others } = await qrTown("resort");
    const stayId = await confirmedStay(t, tourist, others.resort!);
    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "stay", id: stayId }, method: "gcash", reference: "5550005555" });
    await admin.mutation(api.manualPayments.confirm, { paymentId });
    const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Family emergency, we cannot travel." });
    await admin.mutation(api.stayRefunds.approve, { requestId, note: "The place agreed." });
    expect((await admin.query(api.refundTransfers.page, { status: "waiting", paginationOpts: PAGE })).page).toHaveLength(1);

    vi.stubEnv("DEMO_MODE", "true");
    const demo = await bookCharter(tourist, Date.now() + 3 * DAY);
    await tourist.mutation(api.bookings.payBookingFee, { bookingId: demo, method: "gcash" });
    await tourist.mutation(api.bookings.cancel, { bookingId: demo });
    expect((await admin.query(api.refundTransfers.page, { status: "waiting", paginationOpts: PAGE })).page).toHaveLength(1);
  });

  it("money received for a booking that can no longer use it is sent back, not just rejected", async () => {
    const { t, tourist, admin } = await qrTown();
    const bookingId = await bookCharter(tourist);
    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: bookingId }, method: "gcash", reference: "5550006666" });
    // The customer's credit changed, so the amount they sent no longer matches.
    const me = await profileOf(t, "tourist");
    await t.run((ctx) => ctx.db.insert("ledgerEntries", { tenantId: me.tenantId, profileId: me._id, kind: "credit_promo", amount: 1000, ref: "test", balanceAfter: 1000 }));
    await expect(admin.mutation(api.manualPayments.confirm, { paymentId })).rejects.toThrow(/manual_payment_amount_changed/);
    await admin.mutation(api.manualPayments.sendBack, { paymentId, reason: "Your credit changed the price." });
    expect(await tourist.query(api.manualPayments.forSubject, { subject: { kind: "booking", id: bookingId } })).toMatchObject({ status: "returned" });
    expect((await admin.query(api.refundTransfers.page, { status: "waiting", paginationOpts: PAGE })).page).toMatchObject([{ paidReference: "QR-GCASH-5550006666" }]);
    // The same money cannot be claimed for another payment.
    await expect(tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: bookingId }, method: "gcash", reference: "5550006666" })).rejects.toThrow(/payment_reference_used/);
  });

  it("an event cannot be cancelled by either side while its QR deposit waits for the admin", async () => {
    const { t, tourist, others } = await qrTown("venue");
    const venue = others.venue!;
    const restaurantId = await t.run(async (ctx) => (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Bolinao Bay Pavilion")).first())!._id);
    const eventId = await tourist.mutation(api.restaurantEvents.request, { restaurantId, date: localDate(Date.now() + 5 * DAY), time: "17:00", guests: 60, occasion: "Debut", message: "" });
    await venue.mutation(api.restaurantEvents.answer, { eventId, accept: true, reply: "Yes, available.", deposit: 500_000 });
    await tourist.mutation(api.manualPayments.submit, { subject: { kind: "event", id: eventId }, method: "gcash", reference: "5550007777" });
    await expect(tourist.mutation(api.restaurantEvents.cancel, { eventId })).rejects.toThrow(/manual_payment_pending/);
    await expect(venue.mutation(api.restaurantEvents.cancelByPlace, { eventId, reason: "Double booked" })).rejects.toThrow(/customer_payment_pending/);
  });

  it("a stay whose QR payment is rejected after the pay-by time frees the room", async () => {
    const { t, tourist, admin, others } = await qrTown("resort");
    const stayId = await confirmedStay(t, tourist, others.resort!, 5);
    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "stay", id: stayId }, method: "gcash", reference: "5550008888" });
    vi.useFakeTimers({ now: Date.now() + 25 * HOUR });
    await t.mutation(internal.resorts.expireUnpaidStay, { resortBookingId: stayId });
    await admin.mutation(api.manualPayments.reject, { paymentId, reason: "No payment with this reference." });
    vi.advanceTimersByTime(1000);
    await t.finishInProgressScheduledFunctions();
    expect((await t.run((ctx) => ctx.db.get("resortBookings", stayId)))!.status).toBe("cancelled");
  });

  it("an account with a QR payment or refund under way cannot be deleted", async () => {
    const { t, admin, tourist } = await qrTown();
    const me = await profileOf(t, "tourist");
    await t.run(async (ctx) => {
      for (const b of await ctx.db.query("bookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).collect()) await ctx.db.patch("bookings", b._id, { status: "completed" });
      for (const b of await ctx.db.query("resortBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).collect()) await ctx.db.patch("resortBookings", b._id, { status: "declined" });
      for (const b of await ctx.db.query("restaurantOrders").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).collect()) await ctx.db.patch("restaurantOrders", b._id, { status: "served" });
      for (const b of await ctx.db.query("guideBookings").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).collect()) await ctx.db.patch("guideBookings", b._id, { status: "declined" });
      for (const b of await ctx.db.query("restaurantEvents").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).collect()) await ctx.db.patch("restaurantEvents", b._id, { status: "declined" });
      for (const b of await ctx.db.query("restaurantClaims").withIndex("by_touristId", (q) => q.eq("touristId", me._id)).collect()) await ctx.db.patch("restaurantClaims", b._id, { status: "closed" });
      for (const b of await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).collect()) await ctx.db.delete("ledgerEntries", b._id);
      await ctx.db.insert("pushTokens", { profileId: me._id, token: "ExponentPushToken[x]", platform: "android", updatedAt: Date.now() });
    });
    expect((await tourist.query(api.me.deletionCheck, {})).blocker).toBeNull();
    const bookingId = await bookCharter(tourist, Date.now() + 3 * DAY);
    const paymentId = await tourist.mutation(api.manualPayments.submit, { subject: { kind: "booking", id: bookingId }, method: "gcash", reference: "5550009999" });
    await expect(tourist.mutation(api.me.deleteAccount, { confirm: "DELETE" })).rejects.toThrow(/account_has_payment/);
    await admin.mutation(api.manualPayments.sendBack, { paymentId, reason: "Guest asked to stop." });
    await expect(tourist.mutation(api.me.deleteAccount, { confirm: "DELETE" })).rejects.toThrow(/account_has_payment/);
    const [row] = (await admin.query(api.refundTransfers.page, { status: "waiting", paginationOpts: PAGE })).page;
    await admin.mutation(api.refundTransfers.send, { transferId: row!._id, reference: "GC-9" });
    await tourist.mutation(api.me.deleteAccount, { confirm: "DELETE" });
    // The phone gets no more alerts for an account that is gone.
    expect(await t.run((ctx) => ctx.db.query("pushTokens").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).collect())).toEqual([]);
  });
});

describe("business payouts", () => {
  it("record the real transfer: the amount shown, a reference, the full account, never one's own business", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const admin = await signInAs(t, "admin");
    const restaurantId = (await owner.query(api.restaurants.mine, {}))!.restaurant._id;
    const business = { kind: "restaurant" as const, id: restaurantId };
    await owner.mutation(api.payouts.setAccount, { account: { method: "gcash", accountName: "Kubo sa Dagat", accountNumber: "09171234567" } });
    const s = await admin.query(api.payouts.statement, { business });
    expect(s.sendTo).toMatchObject({ accountNumber: "09171234567" });
    expect((await owner.query(api.payouts.mine, {})).account).toMatchObject({ accountNumber: "••••4567" });
    await expect(admin.mutation(api.payouts.send, { business, amount: s.totals.pending - 1, reference: "GC-123" })).rejects.toThrow(/settlement_amount_changed/);
    await expect(admin.mutation(api.payouts.send, { business, amount: s.totals.pending, reference: "" })).rejects.toThrow(/invalid_reference/);
    const me = await profileOf(t, "admin");
    const before = await t.run(async (ctx) => (await ctx.db.get("restaurants", restaurantId))!.ownerId);
    await t.run((ctx) => ctx.db.patch("restaurants", restaurantId, { ownerId: me._id }));
    await expect(admin.mutation(api.payouts.send, { business, amount: s.totals.pending, reference: "GC-123" })).rejects.toThrow(/own_payment/);
    await t.run((ctx) => ctx.db.patch("restaurants", restaurantId, { ownerId: before }));
    expect(await admin.mutation(api.payouts.send, { business, amount: s.totals.pending, reference: "GC-123" })).toEqual({ amount: s.totals.pending, reference: "GC-123" });
  });

  it("a resort given to a new owner does not keep paying the old owner's account", async () => {
    const t = await seededBackend();
    await signUpTourist(t, "new-owner@example.com");
    const owner = await signInAs(t, "resort");
    const admin = await signInAs(t, "admin");
    const { resortId } = await resortRoom(t);
    await owner.mutation(api.resorts.setPayoutAccount, { method: "gcash", accountName: "Old Owner", accountNumber: "09171234567" });
    await admin.mutation(api.listingAdmin.assignOwner, { kind: "resort", id: resortId, account: "new-owner@example.com" });
    expect((await t.run((ctx) => ctx.db.get("resorts", resortId)))!.payoutAccount).toBeUndefined();
  });
});

describe("drivers: arriving, no-shows and booked rides", () => {
  it("a replacement driver's arrival is announced too", async () => {
    const { t, tourist, driver, bookingId, pickupAt } = await acceptedCharter(3 * HOUR);
    at(pickupAt - 30 * MIN);
    await driver.mutation(api.dispatch.markArrived, { bookingId });
    await driver.mutation(api.dispatch.cancelTrip, { bookingId });
    expect((await tourist.query(api.bookings.get, { bookingId })).arrivedAt).toBeNull();
    expect((await bookingOf(t, bookingId)).arrivedAt).toBeUndefined();
  });

  it("a no-show can be recorded only at the pickup", async () => {
    const { driver, bookingId, pickupAt, t } = await acceptedCharter();
    const pickup = (await bookingOf(t, bookingId)).pickupLocation!;
    at(pickupAt + 20 * MIN);
    await expect(driver.mutation(api.dispatch.markNoShow, { bookingId, lat: pickup.lat + 0.05, lng: pickup.lng })).rejects.toThrow(/not_at_pickup/);
    await driver.mutation(api.dispatch.markNoShow, { bookingId, lat: pickup.lat + 0.002, lng: pickup.lng });
    expect((await bookingOf(t, bookingId)).status).toBe("no_show");
  });

  it("a driver whose GPS shows them waiting at the pickup is not cancelled for free as 'late'", async () => {
    const { t, tourist, driver, bookingId, pickupAt } = await acceptedCharter();
    const pickup = (await bookingOf(t, bookingId)).pickupLocation!;
    at(pickupAt - 5 * MIN);
    await driver.mutation(api.bookings.updateLiveLocation, { bookingId, lat: pickup.lat, lng: pickup.lng });
    await driver.mutation(api.dispatch.markArrived, { bookingId });
    at(pickupAt + 3 * HOUR);
    expect((await tourist.query(api.bookings.get, { bookingId })).driverLateAt).toBeNull();
    await expect(tourist.mutation(api.bookings.giveUpOnDriver, { bookingId, action: "cancel" })).rejects.toThrow(/cannot_cancel/);
  });

  it("a driver who switches to the tourist side keeps the rides booked for later", async () => {
    const { t, driver, bookingId } = await acceptedCharter(3 * DAY);
    const p = await profileOf(t, "driver01");
    await t.run((ctx) => ctx.db.patch("profiles", p._id, { roles: ["driver", "tourist"] }));
    await driver.mutation(api.me.switchRole, { role: "tourist" });
    expect((await bookingOf(t, bookingId)).status).toBe("accepted");
  });

  it("the admins hear about a trip nobody started or ended", async () => {
    const { t, bookingId, pickupAt } = await acceptedCharter();
    at(pickupAt + 3 * HOUR);
    await t.mutation(internal.opsWatch.check, {});
    expect(await titlesOf(t, "admin")).toContain("Trip not started");
    await t.run((ctx) => ctx.db.patch("bookings", bookingId, { status: "in_progress" }));
    at(pickupAt + 20 * HOUR);
    await t.mutation(internal.opsWatch.check, {});
    expect(await titlesOf(t, "admin")).toContain("Trip not ended");
  });
});

describe("stays", () => {
  it("a pick-up nobody took can be asked for again, and the resort is told", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const stayId = await confirmedStay(t, tourist, owner, 0);
    const first = await owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId });
    at((await bookingOf(t, first)).dispatchDeadline! + 1000);
    await t.mutation(internal.bookings.expireUnassigned, { bookingId: first });
    expect((await bookingOf(t, first)).status).toBe("cancelled");
    expect(await titlesOf(t, "resort")).toContain("Guest pick-up cancelled");
    if (localDate(Date.now()) === (await t.run((ctx) => ctx.db.get("resortBookings", stayId)))!.checkIn) {
      const second = await owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId });
      expect(second).not.toBe(first);
    }
  });

  it("the admins are told about refund and cash-out requests, and cannot decide their own", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const admin = await signInAs(t, "admin");
    const stayId = await confirmedStay(t, tourist, owner);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "Family emergency, we cannot travel." });
    expect(await titlesOf(t, "admin")).toContain("Stay refund to decide");
    const me = await profileOf(t, "admin");
    await t.run((ctx) => ctx.db.patch("stayRefundRequests", requestId, { touristId: me._id }));
    await expect(admin.mutation(api.stayRefunds.approve, { requestId, note: "For me" })).rejects.toThrow(/own_payment/);

    const p = await profileOf(t, "tourist");
    await t.run((ctx) => ctx.db.insert("ledgerEntries", { tenantId: p.tenantId, profileId: p._id, kind: "credit_cancellation", amount: 5000, ref: "x", balanceAfter: 5000 }));
    await tourist.mutation(api.refunds.request, { amount: 5000, reason: "Going home", payout: { method: "gcash", accountName: "Ana", accountNumber: "09171234567" } });
    expect(await titlesOf(t, "admin")).toContain("Cash-out to send");
  });

  it("a guest can review a stay the place never marked completed", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const stayId = await confirmedStay(t, tourist, owner);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    at(Date.now() + 12 * DAY);
    await t.run((ctx) => ctx.db.patch("resortBookings", stayId, { checkedInAt: Date.now() }));
    await t.mutation(internal.resorts.settleStayDeposit, { resortBookingId: stayId });
    expect((await tourist.query(api.resorts.mine, {})).find((s) => s._id === stayId)!.canReview).toBe(true);
  });

  it("a promotion is not used up by a request the resort declined", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const { resortId, roomId } = await resortRoom(t);
    await t.run((ctx) => ctx.db.patch("resorts", resortId, { promos: [{ id: "p1", name: "Audit promo", percent: 10, from: localDate(Date.now()), through: localDate(Date.now() + 30 * DAY) }] }));
    const dates = { checkIn: localDate(Date.now() + 3 * DAY), checkOut: localDate(Date.now() + 4 * DAY) };
    const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, ...dates, promoId: "p1" });
    const used = async () => (await tourist.query(api.resorts.get, { resortId, onDate: localDate(Date.now()) }))!.promos[0]!.used;
    expect(await used()).toBe(true);
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: false });
    expect(await used()).toBe(false);
  });
});

describe("rules and settings", () => {
  it("claim photos are still purged once hundreds of old claims were done", async () => {
    const t = await seededBackend();
    const p = await profileOf(t, "tourist");
    const last = await t.run(async (ctx) => {
      const restaurantId = (await ctx.db.query("restaurants").first())!._id;
      const charge = (await ctx.db.query("gatewayCharges").first())!;
      const order = (await ctx.db.query("restaurantOrders").first())!;
      const row = { tenantId: p.tenantId, orderId: order._id, restaurantId, touristId: p._id, chargeId: charge._id, reason: "quality" as const, details: "x", amount: 100, photos: [], status: "closed" as const, answerBy: 0 };
      for (let i = 0; i < 500; i++) await ctx.db.insert("restaurantClaims", { ...row, photosPurgedAt: 1 });
      return await ctx.db.insert("restaurantClaims", row);
    });
    at(Date.now() + 400 * DAY);
    await t.mutation(internal.restaurantClaims.purgeOldClaimPhotos, {});
    expect((await t.run((ctx) => ctx.db.get("restaurantClaims", last)))!.photosPurgedAt).toBeDefined();
  });

  it("a change published today does not wipe out one scheduled for later", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const later = localDate(Date.now() + 10 * DAY);
    await admin.mutation(api.admin.createSettingsVersion, { effectiveFrom: later, approvalRef: "LATER-1", values: { "queue.noShowWaitMinutes": 25 } });
    await admin.mutation(api.admin.createSettingsVersion, { effectiveFrom: localDate(Date.now()), approvalRef: "NOW-1", values: { "queue.freeSkipsPerDay": 5 } });
    expect((await admin.query(api.admin.settings, { onDate: localDate(Date.now()) })).inForceSettings!.queue).toMatchObject({ noShowWaitMinutes: 15, freeSkipsPerDay: 5 });
    expect((await admin.query(api.admin.settings, { onDate: later })).inForceSettings!.queue).toMatchObject({ noShowWaitMinutes: 25, freeSkipsPerDay: 5 });
  });

  it("a tour needs the tourist's mobile number, like a ride", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const p = await profileOf(t, "tourist");
    await t.run((ctx) => ctx.db.patch("profiles", p._id, { phone: null }));
    const tour = await t.run(async (ctx) => (await ctx.db.query("tours").first())!);
    await expect(tourist.mutation(internal.tours.book, { tourId: tour._id, pickup: "Terminal", pickupAt: null })).rejects.toThrow(/phone_required/);
  });

  it("a guided tour that already started cannot be cancelled", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const p = await profileOf(t, "tourist");
    const id = await t.run(async (ctx) => {
      const guide = (await ctx.db.query("guides").withIndex("by_status", (q) => q.eq("status", "approved")).first())!;
      return await ctx.db.insert("guideBookings", {
        tenantId: p.tenantId, guideId: guide._id, touristId: p._id, date: localDate(Date.now()), startTime: "00:00", groupSize: 2,
        request: { kind: "hourly", hours: 2, photoAddOn: false }, quote: { lines: [], total: pesos(500) }, note: "", status: "accepted",
      });
    });
    await expect(tourist.mutation(api.guides.cancel, { guideBookingId: id })).rejects.toThrow(/cannot_cancel/);
  });

});

describe("the next person to act is told", () => {
  it("an SOS alerts the admins at once, and only once for repeated presses", async () => {
    const t = await seededBackend();
    await signInAs(t, "admin");
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: 16.39, lng: 119.89 });
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: 16.39, lng: 119.89 });
    expect((await titlesOf(t, "admin")).filter((x) => x === "SOS: call now")).toHaveLength(1);
  });

  it("the admins hear about a new restaurant, a guide's certificate and a resort's permit to check", async () => {
    const t = await seededBackend();
    await signInAs(t, "admin");
    const restaurant = await signInAs(t, "restaurant");
    const guide = await signInAs(t, "guide01");
    const resort = await signInAs(t, "resort");
    const owner = await profileOf(t, "restaurant");
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", owner._id)).collect()) await ctx.db.patch("restaurants", r._id, { ownerId: null });
    });
    await restaurant.mutation(api.restaurants.create, { name: "Audit Grill", description: "Fresh seafood by the shore.", cuisine: "Filipino", address: "Patar, Bolinao", openingHours: "10 AM to 9 PM", phone: "09171234567" });
    await guide.mutation(api.guides.submitCertificate, { number: "BOL-G2027-1", expiresOn: localDate(Date.now() + 300 * DAY) });
    const fileId = await resort.action(api.media.upload, { purpose: "resort_permit", mime: "image/png", bytes: PNG });
    await resort.mutation(api.resortPermits.submit, { fileId, expiresOn: localDate(Date.now() + 300 * DAY) });
    expect(await titlesOf(t, "admin")).toEqual(expect.arrayContaining(["Restaurant to approve", "Guide certificate to verify", "Business permit to check"]));
  });

  it("a ride booked for another day is not shown as on the way", async () => {
    const { tourist, bookingId } = await acceptedCharter(3 * DAY);
    const today = localDate(Date.now());
    const row = (await tourist.query(api.myBookings.list, { type: "ride", today })).rows.find((r) => r.key === `b:${bookingId}`)!;
    expect(row).toMatchObject({ phase: "upcoming", status: "Driver confirmed" });
    expect((await tourist.query(api.live.mine, { today })).rides.map((r) => r.bookingId)).not.toContain(bookingId);
  });
});
