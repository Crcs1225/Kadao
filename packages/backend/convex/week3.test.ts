import { pesos } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEMO_PASSWORD, seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { pilotMetrics } from "./lgu";

const TERMINAL = "BLN-T1";
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + 8 * 3600 * 1000 + n * 86_400_000).toISOString().slice(0, 10);
type Client = Awaited<ReturnType<typeof signInAs>>;

afterEach(() => {
  vi.unstubAllEnvs();
});

async function driverOnDuty(t: TestBackend, username = "driver01") {
  const d = await signInAs(t, username);
  await d.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
  return d;
}

const home = (c: Client) => c.query(api.dispatch.driverHome, { onDate: today() });

async function payRide(tourist: Client, destinationSlug = "patar") {
  const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug, pickup: "Terminal", pickupAt: null });
  await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
  return bookingId;
}

/** Driver accepts the offer for `bookingId` and starts the trip with the tourist's code. */
async function acceptAndStart(t: TestBackend, driver: Client, tourist: Client, bookingId: Id<"bookings">) {
  const { offer } = await home(driver);
  expect(offer?.bookingId).toBe(bookingId);
  await driver.mutation(api.dispatch.respond, { offerId: offer!.offerId, accept: true });
  const { tripCode } = await tourist.query(api.bookings.get, { bookingId });
  await driver.mutation(api.dispatch.startTrip, { bookingId, tripCode, clientEventId: `${bookingId}:start` });
}

async function completeTrip(t: TestBackend, driver: Client, tourist: Client, bookingId: Id<"bookings">) {
  await acceptAndStart(t, driver, tourist, bookingId);
  await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end` });
}

async function rideLine(t: TestBackend) {
  return await t.run(async (ctx) => {
    const q = await ctx.db.query("queues").filter((x) => x.eq(x.field("rotation"), "ride")).unique();
    return Promise.all(q!.line.map(async (id) => (await ctx.db.get("profiles", (await ctx.db.get("drivers", id))!.profileId))!.username));
  });
}

// ───────────────────────── D-07 tours ─────────────────────────

describe("D-07 tours and overtime", () => {
  async function tourOnTrip() {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const tours = await tourist.query(api.catalog.tours, { tenantSlug: "bolinao" });
    const tour = tours.find((x) => x.name === "Sunset & Sand Coastal Trail")!;
    const bookingId = await tourist.mutation(api.tours.book, { tourId: tour._id, pickup: "Terminal", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "maya" });
    await acceptAndStart(t, driver, tourist, bookingId);
    return { t, tourist, driver, bookingId, tour };
  }

  it("a tour is quoted with the package price (cash) and the tour service fee (online), offered via the tour line", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const tour = (await tourist.query(api.catalog.tours, { tenantSlug: "bolinao" }))[0]!;
    const bookingId = await tourist.mutation(api.tours.book, { tourId: tour._id, pickup: "Terminal", pickupAt: null });
    const booking = await tourist.query(api.bookings.get, { bookingId });
    expect(booking).toMatchObject({ kind: "tour", quote: { fare: tour.price, bookingFee: pesos(100), total: tour.price + pesos(100) }, tour: { cutoffTime: "17:00" } });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    expect((await home(driver)).offer).toMatchObject({ bookingId, rotation: "tour", kind: "tour" });
  });

  async function proposedAt(tourist: Awaited<ReturnType<typeof signInAs>>, bookingId: Id<"bookings">) {
    return (await tourist.query(api.bookings.get, { bookingId })).overtime!.proposedAt;
  }

  it("TC-D-07-01 61 min past cutoff at ₱100/h plus the ₱50 return fee shows ₱250", async () => {
    const { tourist, driver, bookingId } = await tourOnTrip();
    await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 61, extraStop: null });
    expect((await tourist.query(api.bookings.get, { bookingId })).overtime).toMatchObject({ amount: pesos(250), status: "proposed", minutesPastCutoff: 61 });
  });

  it("TC-D-07-02 if the tourist declines, no overtime is recorded and earnings show the package price only", async () => {
    const { tourist, driver, bookingId, tour } = await tourOnTrip();
    await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 60, extraStop: "Enchanted Cave" });
    await tourist.mutation(api.tours.respondOvertime, { bookingId, proposedAt: await proposedAt(tourist, bookingId), accept: false });
    await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end` });
    expect((await home(driver)).today.cashFares).toBe(tour.price);
    expect((await tourist.query(api.bookings.get, { bookingId })).overtime?.status).toBe("declined");
  });

  it("confirmed overtime is added to the driver's cash for the day", async () => {
    const { tourist, driver, bookingId, tour } = await tourOnTrip();
    await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 30, extraStop: null });
    await tourist.mutation(api.tours.respondOvertime, { bookingId, proposedAt: await proposedAt(tourist, bookingId), accept: true });
    await expect(driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 90, extraStop: null })).rejects.toThrow(/overtime_already_confirmed/);
    await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end` });
    expect((await home(driver)).today.cashFares).toBe(tour.price + pesos(150));
  });

  it("only the trip's driver proposes, only its tourist answers, and only on a tour under way", async () => {
    const { t, tourist, bookingId } = await tourOnTrip();
    const other = await signInAs(t, "driver02");
    await expect(other.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 60, extraStop: null })).rejects.toThrow(/booking_not_found/);
    await expect(tourist.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 60, extraStop: null })).rejects.toThrow(/forbidden/);
    await expect(tourist.mutation(api.tours.respondOvertime, { bookingId, proposedAt: 0, accept: true })).rejects.toThrow(/no_overtime_to_confirm/);

    const t2 = await seededBackend();
    const tourist2 = await signInAs(t2, "tourist");
    const driver2 = await driverOnDuty(t2);
    const rideId = await payRide(tourist2);
    await acceptAndStart(t2, driver2, tourist2, rideId);
    await expect(driver2.mutation(api.tours.proposeOvertime, { bookingId: rideId, minutesPastCutoff: 60, extraStop: null })).rejects.toThrow(/overtime_not_allowed/);
  });
});

// ───────────────────────── D-08 resorts ─────────────────────────

describe("D-08 resorts", () => {
  const resortNamed = async (c: Client, name: string) => (await c.query(api.catalog.resorts, { tenantSlug: "bolinao", onDate: today() })).find((r) => r.name === name)!;

  it("resorts are ranked verified → pending → unverified", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const tiers = (await tourist.query(api.catalog.resorts, { tenantSlug: "bolinao", onDate: today() })).map((r) => r.tier);
    expect(tiers).toEqual(["verified", "verified", "pending", "unverified"]);
  });

  it("TC-D-08-01 the unverified resort takes no booking, only an inquiry", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const cove = await resortNamed(tourist, "Cove Homestay");
    expect(cove.canBookOnline).toBe(false);
    const detail = (await tourist.query(api.resorts.get, { resortId: cove._id, onDate: today() }))!;
    await expect(tourist.mutation(api.resorts.request, { resortId: cove._id, roomId: detail.rooms[0]!._id, checkIn: plusDays(1), checkOut: plusDays(2) })).rejects.toThrow(/inquiry_only/);
    // The inquiry reaches Cove Homestay's own owner.
    expect(detail.canInquire).toBe(true);
    const id = await tourist.mutation(api.resorts.inquire, { resortId: cove._id, message: "Room for 2?" });
    const owner = await signInAs(t, "resort4");
    expect((await owner.query(api.resorts.dashboard, { onDate: today() })).requests).toMatchObject([{ _id: id, status: "inquiry" }]);
  });

  it("an inquiry reaches the owner, who replies; the tourist sees the reply", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const patar = await resortNamed(tourist, "Patar Seaside Cottages");
    const id = await tourist.mutation(api.resorts.inquire, { resortId: patar._id, message: "Do you have a room for 2 this weekend?" });
    expect((await owner.query(api.resorts.dashboard, { onDate: today() })).requests).toMatchObject([{ _id: id, status: "inquiry", reply: null }]);
    await owner.mutation(api.resorts.replyInquiry, { resortBookingId: id, reply: "Yes, the Family Cottage is free." });
    await expect(owner.mutation(api.resorts.replyInquiry, { resortBookingId: id, reply: "again" })).rejects.toThrow(/already_answered/);
    await expect(tourist.mutation(api.resorts.replyInquiry, { resortBookingId: id, reply: "x" })).rejects.toThrow(/forbidden/);
    expect(await tourist.query(api.resorts.mine, {})).toMatchObject([{ status: "inquiry", resortName: "Patar Seaside Cottages", reply: "Yes, the Family Cottage is free." }]);
  });

  it("TC-D-08-02 a confirmed booking's pick-up enters the ride rotation, paid by the resort", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const driver = await driverOnDuty(t);
    const patar = await resortNamed(tourist, "Patar Seaside Cottages");
    const room = (await tourist.query(api.resorts.get, { resortId: patar._id, onDate: today() }))!.rooms[0]!;
    // The guest arrives today: a pick-up is dispatched at once, so only on the check-in day.
    const stayId = await tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: room._id, checkIn: today(), checkOut: plusDays(2) });

    await expect(owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId })).rejects.toThrow(/pickup_needs_confirmed_booking/);
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
    const pickupId = await owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId });
    await expect(owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId })).rejects.toThrow(/pickup_already_requested/);

    expect((await home(driver)).offer).toMatchObject({ bookingId: pickupId, rotation: "ride", destinationName: "Patar Seaside Cottages" });
    const pickup = await tourist.query(api.bookings.get, { bookingId: pickupId });
    // Priced at Kadao's ride rates and paid in full by the resort: no cash for the driver to collect.
    expect(pickup).toMatchObject({ status: "offering", requestedByResort: true, quote: { prepaid: true }, charter: { tripType: "one_way" }, payment: { method: "resort", amount: pickup.quote.total } });
    // The resort pays, not the tourist: cancelling gives the tourist no credit, and the resort is not billed.
    await tourist.mutation(api.bookings.cancel, { bookingId: pickupId });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
    expect((await owner.query(api.payouts.mine, {})).owedTotal).toBe(0);
  });

  it("a completed pick-up is billed to the resort: taken from payouts, or paid to Kadao directly", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const admin = await signInAs(t, "admin");
    const driver = await driverOnDuty(t);
    const patar = await resortNamed(tourist, "Patar Seaside Cottages");
    const room = (await tourist.query(api.resorts.get, { resortId: patar._id, onDate: today() }))!.rooms[0]!;
    const stayId = await tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: room._id, checkIn: today(), checkOut: plusDays(1) });
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
    const pickupId = await owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId });
    const { offer } = await home(driver);
    await driver.mutation(api.dispatch.respond, { offerId: offer!.offerId, accept: true });
    const pickup = await tourist.query(api.bookings.get, { bookingId: pickupId });
    await driver.mutation(api.dispatch.startTrip, { bookingId: pickupId, tripCode: pickup.tripCode, clientEventId: "pickup-start" });
    await driver.mutation(api.dispatch.endTrip, { bookingId: pickupId, clientEventId: "pickup-end", cashShown: 0 });

    const statement = await owner.query(api.payouts.mine, {});
    expect(statement.owedTotal).toBe(pickup.quote.total);
    expect(statement.pendingDeductions).toMatchObject([{ amount: pickup.quote.total, pickup: true }]);
    expect(statement.totals).toMatchObject({ deductions: pickup.quote.total, pending: -pickup.quote.total, reconciles: true });
    // Ending the trip again bills nothing twice.
    await driver.mutation(api.dispatch.endTrip, { bookingId: pickupId, clientEventId: "pickup-end-2", cashShown: 0 });
    expect((await owner.query(api.payouts.mine, {})).owedTotal).toBe(pickup.quote.total);

    const business = { kind: "resort" as const, id: patar._id };
    expect((await admin.query(api.payouts.overview, {})).map((r) => r._id)).toContain(patar._id);
    await expect(admin.mutation(api.payouts.recordDirectPayment, { business, amount: pickup.quote.total - 1, method: "gcash", reference: "GC-77" })).rejects.toThrow(/settlement_amount_changed/);
    await expect(owner.mutation(api.payouts.recordDirectPayment, { business, amount: pickup.quote.total, method: "gcash", reference: "GC-77" })).rejects.toThrow(/forbidden/);
    await admin.mutation(api.payouts.recordDirectPayment, { business, amount: pickup.quote.total, method: "gcash", reference: "GC-77" });
    expect(await owner.query(api.payouts.mine, {})).toMatchObject({ owedTotal: 0, totals: { deductions: 0, pending: 0, reconciles: true } });
    await expect(admin.mutation(api.payouts.recordDirectPayment, { business, amount: 0, method: "gcash", reference: "GC-78" })).rejects.toThrow(/nothing_to_settle/);
  });

  it("the owner sees only their resort; others cannot answer its requests", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const dash = await owner.query(api.resorts.dashboard, { onDate: today() });
    expect(dash.resort.name).toBe("Patar Seaside Cottages");
    const room = dash.rooms[0]!;
    const stayId = await tourist.mutation(api.resorts.request, { resortId: dash.resort._id, roomId: room._id, checkIn: plusDays(1), checkOut: plusDays(2) });
    expect((await owner.query(api.resorts.dashboard, { onDate: today() })).requests).toMatchObject([{ _id: stayId, status: "requested", guestFirstName: "Marc", nights: 1 }]);
    await expect(tourist.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true })).rejects.toThrow(/forbidden/);
    const dispatcher = await signInAs(t, "dispatcher");
    await expect(dispatcher.query(api.resorts.dashboard, { onDate: today() })).rejects.toThrow(/forbidden/);
  });

  it("stay dates must start today or later, end after they start, and last at most 30 nights", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const patar = await resortNamed(tourist, "Patar Seaside Cottages");
    const room = (await tourist.query(api.resorts.get, { resortId: patar._id, onDate: today() }))!.rooms[0]!;
    const req = (checkIn: string, checkOut: string) => tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: room._id, checkIn, checkOut });
    await expect(req(plusDays(-1), plusDays(1))).rejects.toThrow(/invalid_dates/);
    await expect(req(plusDays(2), plusDays(2))).rejects.toThrow(/invalid_dates/);
    await expect(req(plusDays(1), plusDays(40))).rejects.toThrow(/invalid_dates/);
    await expect(req("2026-13-45", "2027-01-01")).rejects.toThrow(/invalid_dates/);
  });
});

// ───────────────────────── D-09 safety ─────────────────────────

describe("D-09 safety", () => {
  it("TC-D-09-02 a serious report stays open for staff review and leaves the driver in the queue", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const bookingId = await payRide(tourist);
    await completeTrip(t, driver, tourist, bookingId);
    await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    expect(await rideLine(t)).toEqual(["driver01"]);

    expect(await tourist.mutation(api.safety.createReport, { bookingId, category: "unsafe_driving", text: "Overtook on a blind curve.", photoId: null })).toEqual({ suspended: false });
    expect(await rideLine(t)).toEqual(["driver01"]);
    const admin = await signInAs(t, "admin");
    expect((await admin.query(api.admin.reports, {}))[0]).toMatchObject({ serious: true, categoryLabel: "Unsafe driving", driverName: "Ricardo Del Mar", status: "open" });
  });

  it("a serious report rematches the reporting passenger without suspending the driver", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const d1 = await driverOnDuty(t, "driver01");
    const first = await payRide(tourist);
    await completeTrip(t, d1, tourist, first);
    await d1.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    const d2 = await driverOnDuty(t, "driver02");
    const second = await payRide(tourist, "falls");
    expect((await home(d1)).offer?.bookingId).toBe(second);
    await tourist.mutation(api.safety.createReport, { bookingId: first, category: "harassment", text: "", photoId: null });
    expect(await d1.query(api.dispatch.driverAccount, {})).toMatchObject({ status: "approved" });
    expect((await home(d2)).offer?.bookingId).toBe(second);
    const openForD1 = await t.run(async (ctx) => (await ctx.db.query("offers").collect()).filter((o) => o.response === null && o.bookingId === second).map((o) => o.driverId));
    expect(openForD1).toHaveLength(1);
  });

  it("a minor report does not suspend; only the tourist of the booking can report", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const bookingId = await payRide(tourist);
    await completeTrip(t, driver, tourist, bookingId);
    expect(await tourist.mutation(api.safety.createReport, { bookingId, category: "rude", text: "Loud music.", photoId: null })).toEqual({ suspended: false });
    await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    const stranger = await signUpTourist(t, "stranger@example.com");
    await expect(stranger.mutation(api.safety.createReport, { bookingId, category: "harassment", text: "", photoId: null })).rejects.toThrow(/booking_not_found/);
    expect(await rideLine(t)).toEqual(["driver01"]);
  });

  it("SOS is logged for the LGU even without a booking or location; a stranger's booking is not attached", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const bookingId = await payRide(tourist);
    await acceptAndStart(t, driver, tourist, bookingId);
    await tourist.mutation(api.safety.logSos, { bookingId, lat: 16.39, lng: 119.89 });
    // A later press (presses within 30 s count as one incident).
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 31_000);
      await tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });
    } finally {
      vi.useRealTimers();
    }
    const stranger = await signUpTourist(t, "stranger@example.com");
    await stranger.mutation(api.safety.logSos, { bookingId, lat: 999, lng: 119.89 });
    const rows = await t.run((ctx) => ctx.db.query("sosEvents").collect());
    expect(rows.map((r) => [r.bookingId === bookingId, r.lat])).toEqual([[true, 16.39], [false, null], [false, null]]);
    const lgu = await signInAs(t, "lgu");
    expect((await lgu.query(api.lgu.dashboard, { onDate: today() })).incidents.sosLast30Days).toBe(3);
  });
});

// ───────────────────────── D-10 admin ─────────────────────────

describe("D-10 admin", () => {
  const settingsArgs = (values: Record<string, number | string> = {}, overrides: { effectiveFrom?: string; approvalRef?: string } = {}) => ({
    effectiveFrom: today(), approvalRef: "TODA-AGR-2026-12", values, ...overrides,
  });
  const fees = { bookingFee: pesos(15), driverShareOfBookingFee: pesos(5), tourServiceFee: pesos(100), restaurantOrderFee: pesos(10), eventFee: pesos(10), stayFee: pesos(25) };

  it("TC-D-10-02 a ₱15 ride fee the LGU approves applies to new quotes; old bookings keep ₱10", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const superAdmin = await signInAs(t, "superadmin");
    const rideFee = async () => (await tourist.query(api.catalog.rideQuote, { tenantSlug: "bolinao", onDate: today(), destinationSlug: "patar" })).bookingFee;
    const old = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    const { version } = await superAdmin.mutation(api.fees.propose, { effectiveFrom: today(), fees, reason: "Pilot review with the LGU" });
    // A draft is not used until it is published.
    expect(await rideFee()).toBe(pesos(10));
    await superAdmin.mutation(api.fees.approve, { version, resolutionRef: "SB Res. 2026-50" });
    expect(await rideFee()).toBe(pesos(15));
    const fresh = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    expect((await tourist.query(api.bookings.get, { bookingId: old })).quote.bookingFee).toBe(pesos(10));
    expect((await tourist.query(api.bookings.get, { bookingId: fresh })).quote.bookingFee).toBe(pesos(15));
  });

  it("admins draft fees, Super Admins publish, and LGU requests are advisory", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const superAdmin = await signInAs(t, "superadmin");
    const lgu = await signInAs(t, "lgu");
    await expect(lgu.mutation(api.fees.propose, { effectiveFrom: today(), fees, reason: "Not allowed" })).rejects.toThrow(/forbidden/);
    await expect(superAdmin.mutation(api.fees.propose, { effectiveFrom: today(), fees: { ...fees, driverShareOfBookingFee: pesos(20) }, reason: "Too high" })).rejects.toThrow(/invalid_setting/);
    const { version } = await admin.mutation(api.fees.propose, { effectiveFrom: today(), fees, reason: "Per-service fees" });
    await expect(superAdmin.mutation(api.fees.propose, { effectiveFrom: today(), fees, reason: "Second draft" })).rejects.toThrow(/fee_change_pending/);
    await expect(lgu.mutation(api.fees.approve, { version })).rejects.toThrow(/forbidden/);
    await expect(admin.mutation(api.fees.approve, { version })).rejects.toThrow(/forbidden/);
    await expect(lgu.mutation(api.fees.reject, { version, note: "Discuss the stay fee first" })).rejects.toThrow(/forbidden/);
    await lgu.mutation(api.lgu.requestPricingChange, { kind: "fee", version, note: "Discuss the stay fee first" });
    await expect(admin.mutation(api.lgu.requestPricingChange, { kind: "fee", version, note: "No access" })).rejects.toThrow(/forbidden/);
    expect((await admin.query(api.fees.page, {})).versions[0]).toMatchObject({ status: "pending" });
    expect((await admin.query(api.lgu.pricingRequests, { paginationOpts: { numItems: 1, cursor: null } })).page[0])
      .toMatchObject({ kind: "fee", version, note: "Discuss the stay fee first" });
    await superAdmin.mutation(api.fees.approve, { version });
    const next = await superAdmin.mutation(api.fees.propose, { effectiveFrom: today(), fees, reason: "Review the revised schedule" });
    const first = await admin.query(api.fees.history, { paginationOpts: { numItems: 1, cursor: null } });
    expect(first.page.map((fee) => fee.version)).toEqual([next.version]);
    const second = await admin.query(api.fees.history, { paginationOpts: { numItems: 1, cursor: first.continueCursor } });
    expect(second.page.map((fee) => fee.version)).toEqual([version]);
    expect(await superAdmin.query(api.fees.adminSummary, {})).toMatchObject({ pendingVersion: next.version });
    const inbox = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).map((n) => n.title));
    expect(inbox).toEqual(expect.arrayContaining(["Kadao fees to publish", "Kadao fees published"]));
  });

  it("each service uses its own Kadao fee", async () => {
    const t = await seededBackend();
    const superAdmin = await signInAs(t, "superadmin");
    const { version } = await superAdmin.mutation(api.fees.propose, { effectiveFrom: today(), fees, reason: "Per-service fees" });
    await superAdmin.mutation(api.fees.approve, { version });
    const page = await superAdmin.query(api.fees.page, {});
    expect(page.inForce).toMatchObject({ version, fees: { bookingFee: pesos(15), stayFee: pesos(25), restaurantOrderFee: pesos(10) } });
  });

  it("settings are validated and need admin rights; fees are not part of them", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.admin.createSettingsVersion, settingsArgs({ "tours.cutoffTime": "25:00" }))).rejects.toThrow(/invalid_setting/);
    await expect(admin.mutation(api.admin.createSettingsVersion, settingsArgs({ "queue.maxOfferRounds": 0 }))).rejects.toThrow(/invalid_setting/);
    await expect(admin.mutation(api.admin.createSettingsVersion, settingsArgs({ "fees.bookingFee": pesos(50) }))).rejects.toThrow(/invalid_setting/);
    await expect(admin.mutation(api.admin.createSettingsVersion, settingsArgs({ "fees.depositPercent": 77 }))).rejects.toThrow(/deposit_requires_super_admin/);
    await expect(admin.mutation(api.admin.createSettingsVersion, settingsArgs({}, { effectiveFrom: "2020-01-01" }))).rejects.toThrow(/effective_date_in_past/);
    await expect(admin.mutation(api.admin.createSettingsVersion, settingsArgs({}, { approvalRef: "  " }))).rejects.toThrow(/invalid_approval_ref/);
    const lgu = await signInAs(t, "lgu");
    await expect(lgu.mutation(api.admin.createSettingsVersion, settingsArgs())).rejects.toThrow(/forbidden/);
    expect(await admin.mutation(api.admin.createSettingsVersion, settingsArgs({ "queue.maxOfferRounds": 3, "restaurants.respondMinutes": 90 }))).toEqual({ version: 2 });
    const s = await admin.query(api.admin.settings, { onDate: today() });
    expect(s.inForceSettings).toMatchObject({ queue: { maxOfferRounds: 3, acceptWindowSeconds: 30 }, restaurants: { respondMinutes: 90, orderLeadMinutes: 60 } });
  });

  it("TC-D-10-01 a draft fare table is not used for quotes until it is approved", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const admin = await signInAs(t, "admin");
    const quote = () => tourist.query(api.catalog.rideQuote, { tenantSlug: "bolinao", onDate: today(), destinationSlug: "patar" });
    const before = (await quote()).fare;
    const current = (await admin.query(api.admin.fareTables, { onDate: today() })).tables[0]!.entries;
    const withPatar = (fare: number) => current.map((e) => ({ destinationSlug: e.destinationSlug, fare: e.destinationSlug === "patar" ? fare : e.fare }));
    const { version } = await admin.mutation(api.admin.createFareDraft, { effectiveFrom: today(), entries: withPatar(pesos(70)) });
    expect((await quote()).fare).toBe(before);
    expect((await admin.query(api.admin.fareTables, { onDate: today() })).inForceVersion).toBe(1);
    await admin.mutation(api.admin.updateFareDraft, { version, revision: 0, effectiveFrom: today(), entries: withPatar(pesos(75)) });
    await expect(admin.mutation(api.admin.updateFareDraft, { version, revision: 0, effectiveFrom: today(), entries: withPatar(pesos(71)) })).rejects.toThrow(/fare_draft_changed/);
    // Only a Super Admin can publish the reviewed revision.
    const superAdmin = await signInAs(t, "superadmin");
    const publication = { version, revision: 1, approvalRef: "SB-ORD-2026-31" };
    await expect(admin.mutation(api.admin.approveFareTable, publication)).rejects.toThrow(/forbidden/);
    await expect(superAdmin.mutation(api.admin.approveFareTable, { ...publication, revision: 0 })).rejects.toThrow(/fare_draft_changed/);
    const lgu = await signInAs(t, "lgu");
    expect((await lgu.query(api.lgu.approvals, {})).fares.map((f) => f.version)).toEqual([version]);
    await expect(lgu.mutation(api.admin.approveFareTable, publication)).rejects.toThrow(/forbidden/);
    const monitoring = await lgu.query(api.lgu.pricingFares, { paginationOpts: { numItems: 1, cursor: null } });
    expect(monitoring.page[0]).toMatchObject({ version, revision: 1, approvalRef: null });
    const request = { kind: "fare" as const, version, note: "Review the Patar fare" };
    await expect(lgu.mutation(api.lgu.requestPricingChange, { ...request, revision: 0 })).rejects.toThrow(/fare_draft_changed/);
    await lgu.mutation(api.lgu.requestPricingChange, { ...request, revision: 1 });
    expect((await admin.query(api.lgu.pricingRequests, { paginationOpts: { numItems: 1, cursor: null } })).page[0])
      .toMatchObject({ ...request, revision: 1 });
    expect((await lgu.query(api.lgu.pricingFares, { paginationOpts: { numItems: 1, cursor: monitoring.continueCursor } })).page[0]).toMatchObject({ version: 1 });
    const removedRoute = { from: "patar", to: "terminal", fare: pesos(70) };
    await t.run(async (ctx) => {
      const active = (await ctx.db.query("fareTables").first())!;
      await ctx.db.patch("fareTables", active._id, { routes: [removedRoute] });
    });
    expect(await superAdmin.query(api.admin.previewFarePublication, { version })).toMatchObject({ removedRoutes: [removedRoute] });
    await expect(superAdmin.mutation(api.admin.approveFareTable, publication)).rejects.toThrow(/fare_route_removals_need_review/);
    await superAdmin.mutation(api.admin.approveFareTable, {
      ...publication, removedRouteKeys: [JSON.stringify([removedRoute.from, removedRoute.to])],
    });
    expect((await quote()).fare).toBe(pesos(75));
    expect((await lgu.query(api.lgu.approvals, {})).fares).toEqual([]);
    await expect(admin.mutation(api.admin.updateFareDraft, { version, revision: 0, effectiveFrom: today(), entries: withPatar(pesos(1)) })).rejects.toThrow(/fare_table_approved/);
    await expect(admin.mutation(api.admin.createFareDraft, { effectiveFrom: today(), entries: [{ destinationSlug: "nowhere", fare: pesos(5) }] })).rejects.toThrow(/unknown_destination/);
  });

  it("approving the pending driver lets them check in; the resort permit sets the tier", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const applicant = await signInAs(t, "driver16");
    await expect(applicant.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL })).rejects.toThrow(/driver_not_approved/);
    const row = (await admin.query(api.admin.drivers, {})).find((d) => d.username === "driver16")!;
    expect(row.status).toBe("pending");
    await admin.mutation(api.admin.setDriverStatus, { driverId: row._id, status: "approved" });
    await applicant.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });

    const cove = (await admin.query(api.admin.resorts, { onDate: today() })).find((r) => r.name === "Cove Homestay")!;
    expect(cove.tier).toBe("unverified");
    await admin.mutation(api.admin.setResortPermit, { resortId: cove._id, permit: { status: "on_file", expiresOn: plusDays(365) } });
    expect((await admin.query(api.admin.resorts, { onDate: today() })).find((r) => r.name === "Cove Homestay")!.tier).toBe("verified");
  });

  it("suspending a driver from the admin console takes them off duty", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    await driverOnDuty(t, "driver01");
    const row = (await admin.query(api.admin.drivers, {})).find((d) => d.username === "driver01")!;
    await admin.mutation(api.admin.setDriverStatus, { driverId: row._id, status: "suspended" });
    expect(await rideLine(t)).toEqual([]);
  });
});

// ───────────────────────── D-11 LGU ─────────────────────────

describe("D-11 LGU dashboard", () => {
  it("TC-D-11-01 8 of 10 offers accepted in the window shows 80 %", () => {
    const offers = [...Array(8).fill({ response: "accepted" }), { response: "declined" }, { response: "expired" }, { response: null }];
    expect(pilotMetrics(offers, [], []).acceptedInWindowPct).toBe(80);
    expect(pilotMetrics([], [], [])).toMatchObject({ acceptedInWindowPct: null, completionPct: null, averageRating: null });
    expect(pilotMetrics([], [{ status: "completed" }, { status: "completed" }, { status: "cancelled" }, { status: "offering" }], [{ rating: 5 }, { rating: 4 }])).toMatchObject({ completionPct: 67, averageRating: 4.5 });
  });

  it("shows the fare table in force, resorts by tier and bookings by day, with no tourist names; only LGU and admin see it", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await driverOnDuty(t);
    await payRide(tourist);
    await tourist.mutation(internal.bookings.createRide, { destinationSlug: "falls", pickup: "Terminal", pickupAt: null }); // unpaid: not counted
    const lgu = await signInAs(t, "lgu");
    const d = await lgu.query(api.lgu.dashboard, { onDate: today() });
    expect(d.fareTable).toMatchObject({ version: 1, approvalRef: "DEMO-EXAMPLE" });
    expect([d.resorts.verified.length, d.resorts.pending.length, d.resorts.unverified.length]).toEqual([2, 1, 1]);
    expect(d.bookingsPerDay.at(-1)).toEqual({ date: today(), ride: 1, tour: 0 });
    expect(JSON.stringify(d)).not.toContain("Marc");
    await expect(tourist.query(api.lgu.dashboard, { onDate: today() })).rejects.toThrow(/forbidden/);
  });
});

// ───────────────────────── D-12 ratings and credit ─────────────────────────

describe("D-12 ratings and cancellation credit", () => {
  it("TC-D-12-01 a cancelled booking cannot be rated", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bookingId = await payRide(tourist);
    await tourist.mutation(api.bookings.cancel, { bookingId });
    await expect(tourist.mutation(api.reviews.create, { bookingId, rating: 5, comment: "" })).rejects.toThrow(/cannot_rate/);
  });

  it("a completed trip is rated once and the driver's average updates", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const bookingId = await payRide(tourist);
    await completeTrip(t, driver, tourist, bookingId);
    const before = await t.run(async (ctx) => (await ctx.db.query("drivers").first())!);
    await tourist.mutation(api.reviews.create, { bookingId, rating: 1, comment: "  Late pick-up.  " });
    await expect(tourist.mutation(api.reviews.create, { bookingId, rating: 5, comment: "" })).rejects.toThrow(/already_rated/);
    const after = await t.run(async (ctx) => (await ctx.db.get("drivers", before._id))!);
    const n = before.ratingCount!;
    expect(after.ratingCount).toBe(n + 1);
    expect(after.rating).toBeCloseTo((before.rating * n + 1) / (n + 1), 10);
    expect(await tourist.query(api.reviews.forBooking, { bookingId })).toEqual({ rating: 1, comment: "Late pick-up." });
    await expect(tourist.mutation(api.reviews.create, { bookingId, rating: 6, comment: "" })).rejects.toThrow(/already_rated|invalid_rating/);
  });

  it("ratings must be whole stars from 1 to 5, and only the trip's tourist can rate", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const bookingId = await payRide(tourist);
    await completeTrip(t, driver, tourist, bookingId);
    for (const rating of [0, 6, 4.5]) await expect(tourist.mutation(api.reviews.create, { bookingId, rating, comment: "" })).rejects.toThrow(/invalid_rating/);
    const stranger = await signUpTourist(t, "stranger@example.com");
    await expect(stranger.mutation(api.reviews.create, { bookingId, rating: 1, comment: "" })).rejects.toThrow(/booking_not_found/);
  });

  it("TC-D-12-02 ₱10 credit covers a ₱10 fee: paid by credit, balance becomes ₱0", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const first = await payRide(tourist);
    await tourist.mutation(api.bookings.cancel, { bookingId: first, refundTo: "credit" });
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(pesos(10));
    const second = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId: second, method: "gcash" })).toMatchObject({ status: "paid", creditApplied: pesos(10), charged: 0 });
    expect((await tourist.query(api.bookings.get, { bookingId: second })).payment?.method).toBe("credit");
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(0);
  });
});

// ───────────────────────── D-13 demo reset ─────────────────────────

describe("Local admin examples", () => {
  it("seeds dashboard records once without suspending either driver", async () => {
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    const t = await seededBackend();

    expect(await t.mutation(internal.seed.adminExamples, {})).toEqual({ inserted: true });
    expect(await t.mutation(internal.seed.adminExamples, {})).toEqual({ inserted: false });

    // A local backend gives every demo login the shared password.
    const admin = await signInAs(t, "admin", DEMO_PASSWORD);
    expect(await admin.query(api.admin.reports, {})).toEqual(expect.arrayContaining([
      expect.objectContaining({ categoryLabel: "Reported Accident", serious: true, driverStatus: "approved" }),
      expect.objectContaining({ category: "overcharging", serious: false, driverStatus: "approved" }),
    ]));
    expect((await admin.query(api.dispatch.board, { onDate: today() })).rideLine).toHaveLength(7);
    const activity = await admin.query(api.lgu.dashboard, { onDate: today() });
    expect(activity.bookingsPerDay.at(-1)).toMatchObject({ ride: 7 });
  });

  it("refuses to seed examples on hosted deployments", async () => {
    const t = await seededBackend();
    await expect(t.mutation(internal.seed.adminExamples, {})).rejects.toThrow(/local development deployments only/);
  });
});

describe("D-13 demo reset", () => {
  it("is refused on a deployment without DEMO_MODE", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "superadmin");
    vi.stubEnv("DEMO_MODE", undefined);
    await expect(t.action(internal.seed.demoAccounts, { usernames: ["superadmin"] })).rejects.toThrow(/disabled/);
    expect(await admin.query(api.admin.demoStatus, {})).toEqual({ resetAllowed: false });
    await expect(admin.mutation(api.admin.resetDemo, {})).rejects.toThrow(/demo_reset_disabled/);
  });

  it("with DEMO_MODE it returns to the starting state and every demo login keeps working", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    const t = await seededBackend();
    const admin = await signInAs(t, "superadmin");
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    await payRide(tourist);
    expect((await home(driver)).offer).not.toBeNull();
    // An ordinary admin account can never wipe the town's data.
    await expect((await signInAs(t, "admin")).mutation(api.admin.resetDemo, {})).rejects.toThrow(/forbidden/);

    const { relinked } = await admin.mutation(api.admin.resetDemo, {});
    // superadmin, tourist, driver and the admin that tried.
    expect(relinked).toBe(4);
    expect(await tourist.query(api.bookings.mine, {})).toHaveLength(0);
    expect((await tourist.query(api.me.profile, {}))?.name).toBe("Marc");
    expect((await home(driver)).checkedIn).toBe(false);
    await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    const tourist2 = await signInAs(t, "tourist");
    await payRide(tourist2);
    expect((await home(driver)).offer).not.toBeNull();
    const lgu = await signInAs(t, "lgu");
    await expect(lgu.mutation(api.admin.resetDemo, {})).rejects.toThrow(/forbidden/);
  });
});

// ───────────────────────── review findings (regressions) ─────────────────────────

describe("week-3 review fixes", () => {
  async function tourUnderWay() {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const tour = (await tourist.query(api.catalog.tours, { tenantSlug: "bolinao" })).find((x) => x.name === "Sunset & Sand Coastal Trail")!;
    const bookingId = await tourist.mutation(api.tours.book, { tourId: tour._id, pickup: "Terminal", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    await acceptAndStart(t, driver, tourist, bookingId);
    return { t, tourist, driver, bookingId };
  }

  it("a tourist cannot confirm an overtime proposal that the driver replaced after they saw it", async () => {
    const { tourist, driver, bookingId } = await tourUnderWay();
    await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 30, extraStop: null });
    const seen = (await tourist.query(api.bookings.get, { bookingId })).overtime!;
    await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 300, extraStop: null });
    await expect(tourist.mutation(api.tours.respondOvertime, { bookingId, proposedAt: seen.proposedAt, accept: true })).rejects.toThrow(/overtime_changed/);
    expect((await tourist.query(api.bookings.get, { bookingId })).overtime?.status).toBe("proposed");
  });

  it("overtime uses the rate and cutoff the tour was booked with, even after the admin changes them", async () => {
    const { t, tourist, driver, bookingId } = await tourUnderWay();
    const admin = await signInAs(t, "admin");
    await admin.mutation(api.admin.createSettingsVersion, {
      effectiveFrom: today(), approvalRef: "TODA-AGR-2026-40", values: { "tours.cutoffTime": "18:00", "tours.overtimePerHour": pesos(300) },
    });
    await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 61, extraStop: null });
    const b = await tourist.query(api.bookings.get, { bookingId });
    expect(b.overtime?.amount).toBe(pesos(250));
    expect(b.tour?.cutoffTime).toBe("17:00");
    // New tours show the new cutoff from settings.
    expect((await tourist.query(api.catalog.tours, { tenantSlug: "bolinao", onDate: today() }))[0]!.cutoffTime).toBe("18:00");
  });

  it("suspending a driver with an accepted trip gives that trip to the next driver", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const first = await driverOnDuty(t, "driver01");
    const second = await driverOnDuty(t, "driver02");
    const bookingId = await payRide(tourist);
    const { offer } = await home(first);
    await first.mutation(api.dispatch.respond, { offerId: offer!.offerId, accept: true });
    const admin = await signInAs(t, "admin");
    const d1 = (await admin.query(api.admin.drivers, {})).find((d) => d.username === "driver01")!;
    await admin.mutation(api.admin.setDriverStatus, { driverId: d1._id, status: "suspended" });
    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "offering" });
    expect((await home(second)).offer?.bookingId).toBe(bookingId);
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log).toEqual(expect.arrayContaining([expect.objectContaining({ action: "driver.set_status", entityId: d1._id })]));
  });

  it("a trip taken back from a suspended driver gets fresh offer rounds instead of being cancelled", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const d = [await driverOnDuty(t, "driver01"), await driverOnDuty(t, "driver02"), await driverOnDuty(t, "driver03")];
    const bookingId = await payRide(tourist);
    // Round 1: all three pass. Round 2: driver01 and driver02 pass, driver03 accepts.
    for (const i of [0, 1, 2, 0, 1]) await d[i]!.mutation(api.dispatch.respond, { offerId: (await home(d[i]!)).offer!.offerId, accept: false });
    await d[2]!.mutation(api.dispatch.respond, { offerId: (await home(d[2]!)).offer!.offerId, accept: true });
    const admin = await signInAs(t, "admin");
    const d3 = (await admin.query(api.admin.drivers, {})).find((x) => x.username === "driver03")!;
    await admin.mutation(api.admin.setDriverStatus, { driverId: d3._id, status: "suspended" });

    expect(await tourist.query(api.bookings.get, { bookingId })).toMatchObject({ status: "offering" });
    expect((await home(d[0]!)).offer?.bookingId).toBe(bookingId);
    // The fresh rounds still end: two more full passes cancel it and return the fee.
    for (const i of [0, 1, 0, 1]) await d[i]!.mutation(api.dispatch.respond, { offerId: (await home(d[i]!)).offer!.offerId, accept: false });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("cancelled");
  });

  it("a trip under way when the driver is suspended can still be finished (driver or dispatcher)", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const bookingId = await payRide(tourist);
    await acceptAndStart(t, driver, tourist, bookingId);
    expect(await tourist.mutation(api.safety.createReport, { bookingId, category: "unsafe_driving", text: "Too fast.", photoId: null })).toEqual({ suspended: false });
    const admin = await signInAs(t, "admin");
    const [report] = await admin.query(api.admin.reports, {});
    await admin.mutation(api.admin.setDriverStatus, { driverId: report!.driverId, status: "suspended" });
    expect(await driver.query(api.dispatch.driverAccount, {})).toMatchObject({ status: "suspended", finishingTrip: { bookingId } });
    const dispatcher = await signInAs(t, "dispatcher");
    const board = await dispatcher.query(api.dispatch.board, { onDate: today() });
    expect(board.onTrip).toEqual([expect.objectContaining({ suspended: true, assisted: true, trip: expect.objectContaining({ bookingId }) })]);
    await dispatcher.mutation(api.dispatch.endTripForDriver, { bookingId, cashReceived: true, clientEventId: `${bookingId}:end` });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("completed");
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log).toEqual(expect.arrayContaining([expect.objectContaining({ action: "driver.set_status" })]));
  });

  it("a fare table that leaves out a priced destination is refused (it would make it unbookable)", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.admin.createFareDraft, { effectiveFrom: today(), entries: [{ destinationSlug: "patar", fare: pesos(70) }] })).rejects.toThrow(/fare_table_missing_destinations/);
  });

  it("repeated five-star ratings move a 4.8 average up instead of freezing it", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const id = await t.run(async (ctx) => {
      const d = (await ctx.db.query("drivers").first())!;
      await ctx.db.patch("drivers", d._id, { rating: 4.8, ratingCount: 10 });
      return d._id;
    });
    for (let i = 0; i < 3; i++) {
      const bookingId = await payRide(tourist);
      await completeTrip(t, driver, tourist, bookingId);
      await tourist.mutation(api.reviews.create, { bookingId, rating: 5, comment: "" });
      await driver.mutation(api.dispatch.checkInWithCode, { terminalCode: TERMINAL });
    }
    const after = await t.run(async (ctx) => (await ctx.db.get("drivers", id))!);
    expect(after.rating).toBeGreaterThan(4.84);
  });

  it("SOS coordinates are dropped after 30 days; the event stays for the LGU count", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: 16.39, lng: 119.89 });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 31 * 86_400_000);
      expect(await t.mutation(internal.safety.purgeOldSosLocations, {})).toBe(1);
    } finally {
      vi.useRealTimers();
    }
    expect(await t.run((ctx) => ctx.db.query("sosEvents").collect())).toEqual([expect.objectContaining({ lat: null, lng: null, located: false })]);
  });
});

// ───────────────────────── second review (regressions) ─────────────────────────

describe("week-3 second review fixes", () => {
  it("automatic credit checkout never charges the method when the credit is gone", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    await expect(tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash", creditOnly: true })).rejects.toThrow(/credit_insufficient/);
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("pending_payment");
    expect(await t.run((ctx) => ctx.db.query("payments").collect())).toEqual([]);
  });

  it("only an applicant can be rejected; an active driver is suspended instead", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const drivers = await admin.query(api.admin.drivers, {});
    const active = drivers.find((d) => d.username === "driver01")!;
    const applicant = drivers.find((d) => d.username === "driver16")!;
    await expect(admin.mutation(api.admin.setDriverStatus, { driverId: active._id, status: "rejected" })).rejects.toThrow(/invalid_status_change/);
    await admin.mutation(api.admin.setDriverStatus, { driverId: applicant._id, status: "rejected" });
  });

  it("a verified resort with no owner account takes no booking request", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const inn = (await tourist.query(api.catalog.resorts, { tenantSlug: "bolinao", onDate: today() })).find((r) => r.name === "Lighthouse View Inn")!;
    await t.run((ctx) => ctx.db.patch("resorts", inn._id, { ownerId: null }));
    const detail = (await tourist.query(api.resorts.get, { resortId: inn._id, onDate: today() }))!;
    expect(detail).toMatchObject({ tier: "verified", canBookOnline: false, canInquire: false });
    await expect(tourist.mutation(api.resorts.request, { resortId: inn._id, roomId: detail.rooms[0]!._id, checkIn: plusDays(1), checkOut: plusDays(2) })).rejects.toThrow(/resort_not_on_kadao/);
  });

  it("a legacy returned fare draft cannot be published until revised", async () => {
    const t = await seededBackend();
    const admin = await signInAs(t, "admin");
    const lgu = await signInAs(t, "lgu");
    const current = (await admin.query(api.admin.fareTables, { onDate: today() })).tables[0]!.entries;
    const withPatar = (fare: number) => current.map((e) => ({ destinationSlug: e.destinationSlug, fare: e.destinationSlug === "patar" ? fare : e.fare }));
    const { version } = await admin.mutation(api.admin.createFareDraft, { effectiveFrom: today(), entries: withPatar(pesos(90)) });
    const superAdmin = await signInAs(t, "superadmin");
    await expect(lgu.mutation(api.admin.rejectFareTable, { version, note: "Too high for Patar" })).rejects.toThrow(/forbidden/);
    await superAdmin.mutation(api.admin.rejectFareTable, { version, note: "Too high for Patar" });
    await expect(superAdmin.mutation(api.admin.approveFareTable, { version, revision: 1, approvalRef: "SB-TEST-01" })).rejects.toThrow(/fare_draft_returned/);
    expect((await lgu.query(api.lgu.approvals, {})).fares[0]).toMatchObject({ version, note: "Too high for Patar" });
    await admin.mutation(api.admin.updateFareDraft, { version, revision: 1, effectiveFrom: today(), entries: withPatar(pesos(70)) });
    expect((await lgu.query(api.lgu.approvals, {})).fares[0]).toMatchObject({ version, note: null });
    await superAdmin.mutation(api.admin.approveFareTable, { version, revision: 2, approvalRef: "SB-TEST-01" });
    const row = (await admin.query(api.admin.fareTables, { onDate: today() })).tables.find((x) => x.version === version)!;
    expect(row.approvalRef).toBe("SB-TEST-01");
  });

  it("ending a trip with a cash amount that changed meanwhile is refused", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const tour = (await tourist.query(api.catalog.tours, { tenantSlug: "bolinao" })).find((x) => x.name === "Sunset & Sand Coastal Trail")!;
    const bookingId = await tourist.mutation(api.tours.book, { tourId: tour._id, pickup: "Terminal", pickupAt: null });
    await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" });
    await acceptAndStart(t, driver, tourist, bookingId);
    await driver.mutation(api.tours.proposeOvertime, { bookingId, minutesPastCutoff: 30, extraStop: null });
    const shown = (await tourist.query(api.bookings.get, { bookingId })).quote.fare;
    const ot = (await tourist.query(api.bookings.get, { bookingId })).overtime!;
    await tourist.mutation(api.tours.respondOvertime, { bookingId, proposedAt: ot.proposedAt, accept: true });
    await expect(driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end`, cashShown: shown })).rejects.toThrow(/cash_amount_changed/);
    await driver.mutation(api.dispatch.endTrip, { bookingId, clientEventId: `${bookingId}:end`, cashShown: shown + ot.amount });
    expect((await tourist.query(api.bookings.get, { bookingId })).status).toBe("completed");
  });

  it("many newer drafts and future versions do not hide the settings and fares in force", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const quote = () => tourist.query(api.catalog.rideQuote, { tenantSlug: "bolinao", onDate: today(), destinationSlug: "patar" });
    const before = await quote();
    await t.run(async (ctx) => {
      const s = (await ctx.db.query("settingsVersions").first())!;
      const f = (await ctx.db.query("fareTables").first())!;
      for (let i = 0; i < 60; i++) {
        await ctx.db.insert("settingsVersions", { tenantId: s.tenantId, version: 100 + i, effectiveFrom: "2099-01-01", approvalRef: "FUTURE", settings: s.settings });
        await ctx.db.insert("fareTables", { tenantId: f.tenantId, version: 100 + i, effectiveFrom: today(), lguApprovalRef: null, entries: [] });
      }
    });
    expect(await quote()).toEqual(before);
  });

  it("a retried report is refused and does not create a second incident", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const driver = await driverOnDuty(t);
    const bookingId = await payRide(tourist);
    await completeTrip(t, driver, tourist, bookingId);
    const report = { bookingId, category: "unsafe_driving" as const, text: "Too fast.", photoId: null };
    await tourist.mutation(api.safety.createReport, report);
    await expect(tourist.mutation(api.safety.createReport, report)).rejects.toThrow(/already_reported/);
    expect(await t.run((ctx) => ctx.db.query("reports").collect())).toHaveLength(1);
  });

  it("impossible calendar dates are refused for a stay", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const patar = (await tourist.query(api.catalog.resorts, { tenantSlug: "bolinao", onDate: today() })).find((r) => r.name === "Patar Seaside Cottages")!;
    const detail = (await tourist.query(api.resorts.get, { resortId: patar._id, onDate: today() }))!;
    const year = Number(today().slice(0, 4)) + 1;
    await expect(tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: detail.rooms[0]!._id, checkIn: `${year}-02-28`, checkOut: `${year}-02-30` })).rejects.toThrow(/invalid_dates/);
  });
});

// ───────────────────────── third review (regressions) ─────────────────────────

describe("week-3 third review fixes", () => {
  it("a pick-up for a stay that starts on a later day is refused (it would dispatch a driver now)", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const patar = (await tourist.query(api.catalog.resorts, { tenantSlug: "bolinao", onDate: today() })).find((r) => r.name === "Patar Seaside Cottages")!;
    const room = (await tourist.query(api.resorts.get, { resortId: patar._id, onDate: today() }))!.rooms[0]!;
    const stayId = await tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: room._id, checkIn: plusDays(7), checkOut: plusDays(9) });
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
    await expect(owner.mutation(api.resorts.requestPickup, { resortBookingId: stayId })).rejects.toThrow(/pickup_only_on_check_in_day/);
    expect(await t.run((ctx) => ctx.db.query("bookings").collect())).toEqual([]);
  });

  it("an unpaid booking cannot be paid long after its pickup time", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 31 * 60 * 1000);
      await expect(tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" })).rejects.toThrow(/booking_expired/);
    } finally {
      vi.useRealTimers();
    }
    expect(await t.run((ctx) => ctx.db.query("payments").collect())).toEqual([]);
  });

  it("the LGU and admin views find the fare table in force behind many newer drafts", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => {
      const f = (await ctx.db.query("fareTables").first())!;
      for (let i = 0; i < 60; i++) await ctx.db.insert("fareTables", { tenantId: f.tenantId, version: 100 + i, effectiveFrom: today(), lguApprovalRef: null, entries: [] });
    });
    const lgu = await signInAs(t, "lgu");
    expect((await lgu.query(api.lgu.dashboard, { onDate: today() })).fareTable?.version).toBe(1);
    const admin = await signInAs(t, "admin");
    const view = await admin.query(api.admin.fareTables, { onDate: today() });
    expect(view.inForceVersion).toBe(1);
    expect(view.tables.some((x) => x.version === 1)).toBe(true);
  });
});

// ───────────────────────── security review (regressions) ─────────────────────────

describe("security review fixes", () => {
  it("repeated SOS presses within 30 s count as one incident", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    for (let i = 0; i < 5; i++) await tourist.mutation(api.safety.logSos, { bookingId: null, lat: 16.39, lng: 119.89 });
    expect(await t.run((ctx) => ctx.db.query("sosEvents").collect())).toHaveLength(1);
  });

  it("adds coordinates to a recent locationless SOS when the location becomes available", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: 16.39, lng: 119.89 });
    await tourist.mutation(api.safety.logSos, { bookingId: null, lat: null, lng: null });
    expect(await t.run((ctx) => ctx.db.query("sosEvents").collect())).toEqual([
      expect.objectContaining({ lat: 16.39, lng: 119.89, located: true }),
    ]);
  });

  it("a tourist cannot flood a resort: at most 3 open requests and inquiries", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const patar = (await tourist.query(api.catalog.resorts, { tenantSlug: "bolinao", onDate: today() })).find((r) => r.name === "Patar Seaside Cottages")!;
    const room = (await tourist.query(api.resorts.get, { resortId: patar._id, onDate: today() }))!.rooms[0]!;
    await tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: room._id, checkIn: plusDays(1), checkOut: plusDays(2) });
    await tourist.mutation(api.resorts.inquire, { resortId: patar._id, message: "Pets allowed?" });
    await tourist.mutation(api.resorts.inquire, { resortId: patar._id, message: "Parking?" });
    await t.run(async (ctx) => {
      const original = await ctx.db.query("resortBookings").withIndex("by_resortId_and_status", (q) => q.eq("resortId", patar._id).eq("status", "requested")).first();
      if (!original) throw new Error("Missing stay request");
      const { _id, _creationTime, ...stay } = original;
      await Promise.all(Array.from({ length: 101 }, () => ctx.db.insert("resortBookings", { ...stay, status: "declined" })));
    });
    await expect(tourist.mutation(api.resorts.inquire, { resortId: patar._id, message: "Breakfast?" })).rejects.toThrow(/too_many_open_requests/);
    await expect(tourist.mutation(api.resorts.request, { resortId: patar._id, roomId: room._id, checkIn: plusDays(3), checkOut: plusDays(4) })).rejects.toThrow(/too_many_open_requests/);
  });
});
