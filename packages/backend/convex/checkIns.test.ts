import { checkInQrText } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

/** Check-in QR (2026-12-20): the partner's scan is the only proof the tourist came. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

afterEach(() => vi.useRealTimers());

/** Midday tomorrow in Manila, so a visit a few hours later is still the same local day. */
function atMiddayTomorrow() {
  const day = localDate(Date.now() + DAY);
  vi.useFakeTimers({ now: new Date(`${day}T12:00:00+08:00`).getTime(), toFake: ["Date"] });
}

function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

async function paidStay(t: TestBackend) {
  const tourist = await signInAs(t, "tourist");
  const owner = await signInAs(t, "resort");
  const { resortId, roomId } = await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
    const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
    const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
    return { resortId: resort._id, roomId: room._id };
  });
  const checkIn = localDate(Date.now() + 2 * DAY);
  const checkOut = localDate(Date.now() + 4 * DAY);
  const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn, checkOut, guests: 2 });
  await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
  return { tourist, owner, stayId, checkIn, checkOut };
}

describe("check-in QR: stays", () => {
  it("only a paid stay gets a QR; its own place scans it at check-in and again at check-out to complete it", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId } = await paidStay(t);
    const stranger = await signUpTourist(t, "stranger@example.com");
    const otherPlace = await signInAs(t, "restaurant");

    // Confirmed but not paid yet: no QR.
    expect(await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId })).toBeNull();
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const pass = (await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId }))!;
    expect(pass.token).toMatch(/^[a-f0-9]{32}$/);
    // The same QR every time; another tourist cannot get it.
    expect((await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId }))!.token).toBe(pass.token);
    await expect(stranger.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId })).rejects.toThrow(/booking_not_found/);

    const qr = checkInQrText("stay", pass.token);
    // Not a check-in QR, a made-up token, or the wrong kind: refused.
    await expect(owner.mutation(api.checkIns.scan, { text: "KADAO-TRIP:ABC-123" })).rejects.toThrow(/not_a_check_in_qr/);
    await expect(owner.mutation(api.checkIns.scan, { text: checkInQrText("stay", "f".repeat(32)) })).rejects.toThrow(/check_in_not_found/);
    await expect(owner.mutation(api.checkIns.scan, { text: checkInQrText("tour", pass.token) })).rejects.toThrow(/check_in_not_found/);
    // Before the check-in day.
    await expect(owner.mutation(api.checkIns.scan, { text: qr })).rejects.toThrow(/check_in_wrong_day/);

    // Check-in day: the first scan checks the guest in; a second scan before check-out day only says when.
    vi.useFakeTimers({ now: Date.now() + 2 * DAY, toFake: ["Date"] });
    await expect(otherPlace.mutation(api.checkIns.scan, { text: qr })).rejects.toThrow();
    await expect(tourist.mutation(api.checkIns.scan, { text: qr })).rejects.toThrow();
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ kind: "stay", step: "checked_in", guest: "Marc" });
    // The open QR sees the scan live; nobody else can read it.
    expect((await tourist.query(api.checkIns.passScans, { kind: "stay", bookingId: stayId }))?.scannedAt).toEqual(expect.any(Number));
    expect(await stranger.query(api.checkIns.passScans, { kind: "stay", bookingId: stayId })).toBeNull();
    expect(await owner.query(api.checkIns.passScans, { kind: "stay", bookingId: stayId })).toBeNull();
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "waiting", already: true });
    expect((await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId }))).toMatchObject({ finishedAt: null });

    // Check-out day: only the scan completes the stay, not the button.
    vi.setSystemTime(Date.now() + 2 * DAY);
    await expect(owner.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow(/complete_by_scan/);
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "completed" });
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "waiting" });
    // The tourist's tracker has both scans.
    const done = (await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId }))!;
    expect(done.scannedAt).not.toBeNull();
    expect(done.finishedAt).not.toBeNull();
  });

  it("a stay never scanned at arrival cannot be completed", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId } = await paidStay(t);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    vi.useFakeTimers({ now: Date.now() + 4 * DAY, toFake: ["Date"] });
    await expect(owner.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow(/check_in_scan_required/);
  });
});

describe("check-in QR: stays never scanned in", () => {
  it("are flagged once to the admins, listed, and completed by an admin, counted against the place", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId, checkOut } = await paidStay(t);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const admin = await signInAs(t, "admin");
    const today = () => localDate(Date.now());

    // On the check-out day it is not over yet.
    vi.useFakeTimers({ now: Date.now() + 4 * DAY, toFake: ["Date"] });
    expect(await admin.query(api.checkIns.unscannedQueue, { today: today() })).toEqual([]);
    await expect(admin.mutation(api.checkIns.completeUnscannedStay, { resortBookingId: stayId, note: "Guest confirmed" })).rejects.toThrow(/not_an_unscanned_stay/);

    vi.setSystemTime(Date.now() + 3 * DAY);
    await t.mutation(internal.resorts.settleStayDeposit, { resortBookingId: stayId });
    expect(await t.run(async (ctx) => {
      const stay = (await ctx.db.get("resortBookings", stayId))!;
      return (await ctx.db.get("gatewayCharges", stay.chargeId!))!.status;
    })).toBe("held");
    const before = await t.run(async (ctx) => (await ctx.db.query("opsAlerts").collect()).length);
    await t.mutation(internal.opsWatch.check, {});
    await t.mutation(internal.opsWatch.check, {});
    const alerts = await t.run(async (ctx) => (await ctx.db.query("opsAlerts").collect()).map((a) => a.key));
    expect(alerts.filter((k) => k === `unscanned_stay:${stayId}`)).toHaveLength(1);
    expect(alerts.length).toBe(before + 1);

    const queue = await admin.query(api.checkIns.unscannedQueue, { today: today() });
    expect(queue).toEqual([expect.objectContaining({ _id: stayId, checkOut, place: expect.objectContaining({ missedScans: 0 }) })]);
    // Not the place, and a note is needed.
    await expect(owner.mutation(api.checkIns.completeUnscannedStay, { resortBookingId: stayId, note: "Guest confirmed" })).rejects.toThrow();
    await expect(admin.mutation(api.checkIns.completeUnscannedStay, { resortBookingId: stayId, note: "" })).rejects.toThrow(/invalid_decision_note/);

    await admin.mutation(api.checkIns.completeUnscannedStay, { resortBookingId: stayId, note: "Guest confirmed by phone" });
    const { stay, resort, charge } = await t.run(async (ctx) => {
      const stay = (await ctx.db.get("resortBookings", stayId))!;
      return { stay, resort: (await ctx.db.get("resorts", stay.resortId))!, charge: (await ctx.db.get("gatewayCharges", stay.chargeId!))! };
    });
    expect(stay.completedAt).toBeDefined();
    expect(charge.status).not.toBe("held");
    expect(resort.missedCheckInScans).toBe(1);
    expect(await admin.query(api.checkIns.unscannedQueue, { today: today() })).toEqual([]);
    await expect(admin.mutation(api.checkIns.completeUnscannedStay, { resortBookingId: stayId, note: "Again" })).rejects.toThrow(/not_an_unscanned_stay/);
  });

  it("finds a paid stay behind 200 older unpaid stays", async () => {
    const t = await seededBackend();
    const { tourist, stayId, checkIn } = await paidStay(t);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    await t.run(async (ctx) => {
      const { tenantId, resortId, roomId, touristId } = (await ctx.db.get("resortBookings", stayId))!;
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert("resortBookings", { tenantId, resortId, roomId, touristId, checkIn,
          checkOut: localDate(Date.now() + 3 * DAY), status: "confirmed", pickupBookingId: null });
      }
    });
    const admin = await signInAs(t, "admin");
    const queue = await admin.query(api.checkIns.unscannedQueue, { today: localDate(Date.now() + 5 * DAY) });
    expect(queue.map((s) => s._id)).toContain(stayId);
  });

  it("a stay that was scanned in is not on the list", async () => {
    const t = await seededBackend();
    const { tourist, owner, stayId } = await paidStay(t);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const qr = checkInQrText("stay", (await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId }))!.token);
    vi.useFakeTimers({ now: Date.now() + 2 * DAY, toFake: ["Date"] });
    await owner.mutation(api.checkIns.scan, { text: qr });
    vi.setSystemTime(Date.now() + 3 * DAY);
    const admin = await signInAs(t, "admin");
    expect(await admin.query(api.checkIns.unscannedQueue, { today: localDate(Date.now()) })).toEqual([]);
    // A refund request from a guest who was scanned in shows it to the admin.
    await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "The room had no water at all" });
    const [request] = await admin.query(api.stayRefunds.queue, { status: "requested" });
    expect(request!.stay!.checkedInAt).toEqual(expect.any(Number));
  });
});

describe("check-in QR: restaurant orders", () => {
  async function paidOrder(t: TestBackend, fulfillment: "dine_in" | "delivery" = "dine_in") {
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "restaurant");
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const dish = mine.menu.find((i) => i.available)!;
    const orderId = await tourist.mutation(api.restaurantOrders.create, {
      restaurantId: mine.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment, items: [{ menuItemId: dish._id, qty: 1 }],
      ...(fulfillment === "delivery" ? { deliveryAddress: "Patar Beach Road" } : {}),
    });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    return { tourist, owner, orderId };
  }

  it("Served needs the scan; a scan once the order is ready serves it", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const { tourist, owner, orderId } = await paidOrder(t);
    const venue = await signInAs(t, "venue");
    const qr = checkInQrText("food", (await tourist.mutation(api.checkIns.myPass, { kind: "food", bookingId: orderId }))!.token);
    for (let i = 0; i < 3; i++) await owner.mutation(api.restaurantOrders.advance, { orderId });
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" })).rejects.toThrow(/complete_by_scan/);
    await expect(venue.mutation(api.checkIns.scan, { text: qr })).rejects.toThrow(/check_in_not_found/);

    // Ready: the one scan is both the arrival and the hand-over.
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ kind: "food", step: "completed" });
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).status).toBe("served");
  });

  it("a scan while the kitchen is still cooking records the arrival; the next scan once it is ready serves it", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const { tourist, owner, orderId } = await paidOrder(t);
    const qr = checkInQrText("food", (await tourist.mutation(api.checkIns.myPass, { kind: "food", bookingId: orderId }))!.token);
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "checked_in" });
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "waiting" });
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).status).toBe("confirmed");
    for (let i = 0; i < 3; i++) await owner.mutation(api.restaurantOrders.advance, { orderId });
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "completed" });
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).status).toBe("served");
  });
});

describe("check-in QR: guided tours", () => {
  it("the guide's scan on the tour day starts it, and completing needs it", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const guide = await signInAs(t, "guide01");
    const resort = await signInAs(t, "resort");
    const date = localDate(Date.now());
    const lorna = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: date })).find((g) => g.name === "Lorna Castro")!;
    const tourId = await t.run(async (ctx) => {
      const marc = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
      return await ctx.db.insert("guideBookings", {
        tenantId: marc.tenantId, guideId: lorna._id, touristId: marc._id, date, startTime: "09:00", groupSize: 2,
        request: { kind: "hourly", hours: 1, photoAddOn: false }, quote: { lines: [], total: 0 }, note: "", status: "accepted",
      });
    });
    const qr = checkInQrText("tour", (await tourist.mutation(api.checkIns.myPass, { kind: "tour", bookingId: tourId }))!.token);
    // The tour ended at 10:00; it is midday.
    await expect(guide.mutation(api.guides.complete, { guideBookingId: tourId })).rejects.toThrow(/check_in_scan_required/);
    await expect(resort.mutation(api.checkIns.scan, { text: qr })).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch("guideBookings", tourId, { startTime: "14:00" }));
    const canCancel = async () => (await guide.query(api.guides.dashboard, { onDate: date }))?.upcoming.find((b) => b._id === tourId)?.canCancel;
    expect(await canCancel()).toBe(true);
    expect(await guide.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ kind: "tour", step: "checked_in", guest: "Marc" });
    expect(await canCancel()).toBe(false);
    await expect(guide.mutation(api.guides.cancelByGuide, { guideBookingId: tourId, reason: "Schedule change" })).rejects.toThrow(/cannot_cancel/);
    vi.setSystemTime(Date.now() + 4 * HOUR);
    // Started: the button does not finish it, the second scan does.
    await expect(guide.mutation(api.guides.complete, { guideBookingId: tourId })).rejects.toThrow(/complete_by_scan/);
    expect(await guide.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "completed" });
    expect(await tourist.query(api.guides.myBookings, {})).toEqual(expect.arrayContaining([expect.objectContaining({ _id: tourId, status: "completed" })]));
  });
});
