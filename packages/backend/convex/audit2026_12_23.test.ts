import { checkInQrText } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import { localDate } from "./lib/time";

/** Audit 2026-12-23: everything between production and sandbox, before the release. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

afterEach(() => vi.useRealTimers());

function atMiddayTomorrow() {
  const day = localDate(Date.now() + DAY);
  vi.useFakeTimers({ now: new Date(`${day}T12:00:00+08:00`).getTime(), toFake: ["Date"] });
}

/** A paid dine-in order for 14:00 today, accepted and cooked, with the customer's QR. */
async function readyOrder(t: TestBackend, { arrived }: { arrived: boolean }) {
  const tourist = await signInAs(t, "tourist");
  const owner = await signInAs(t, "restaurant");
  const mine = (await owner.query(api.restaurants.mine, {}))!;
  const dish = mine.menu.find((i) => i.available)!;
  const orderId = await tourist.mutation(api.restaurantOrders.create, {
    restaurantId: mine.restaurant._id, date: localDate(Date.now()), time: "14:00", pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty: 1 }],
  });
  await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
  await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
  const text = checkInQrText("food", (await tourist.mutation(api.checkIns.myPass, { kind: "food", bookingId: orderId }))!.token);
  if (arrived) await owner.mutation(api.checkIns.scan, { text });
  for (let i = 0; i < 3; i++) await owner.mutation(api.restaurantOrders.advance, { orderId });
  return { owner, orderId };
}

async function resortRoom(t: TestBackend) {
  return await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
    const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
    const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
    return { resortId: resort._id, roomId: room._id };
  });
}

async function requestStay(t: TestBackend) {
  const tourist = await signInAs(t, "tourist");
  const owner = await signInAs(t, "resort");
  const place = await resortRoom(t);
  const stayId = await tourist.mutation(api.resorts.request, { ...place, checkIn: localDate(Date.now() + 5 * DAY), checkOut: localDate(Date.now() + 6 * DAY), guests: 2 });
  await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
  return { tourist, owner, stayId, ...place };
}

describe("audit 2026-12-23: food orders", () => {
  it("a customer scanned in but not scanned at the hand-over does not lock the restaurant's money: from the next day it can be marked served", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const { owner, orderId } = await readyOrder(t, { arrived: true });
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" })).rejects.toThrow(/complete_by_scan/);
    vi.setSystemTime(Date.now() + DAY);
    await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" });
    const { order, charge } = await t.run(async (ctx) => {
      const order = (await ctx.db.get("restaurantOrders", orderId))!;
      return { order, charge: (await ctx.db.get("gatewayCharges", order.chargeId!))! };
    });
    expect(order.status).toBe("served");
    expect(charge.status).toBe("released");
  });

  it("an order never scanned in still cannot be marked served, also the next day", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const { owner, orderId } = await readyOrder(t, { arrived: false });
    vi.setSystemTime(Date.now() + DAY);
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" })).rejects.toThrow(/complete_by_scan/);
  });
});

describe("audit 2026-12-23: stays with nothing to pay online", () => {
  it("a confirmed stay with no deposit and no Kadao fee is not cancelled as unpaid, and the guest gets the QR", async () => {
    const t = await seededBackend();
    await t.run(async (ctx) => {
      for (const s of await ctx.db.query("settingsVersions").collect()) await ctx.db.patch("settingsVersions", s._id, { settings: { ...s.settings, fees: { ...s.settings.fees, stayFee: 0, stayFeeBps: 0 } } });
      for (const f of await ctx.db.query("feeSchedules").collect()) await ctx.db.patch("feeSchedules", f._id, { fees: { ...f.fees, stayFee: 0, stayFeeBps: 0 } });
    });
    const owner = await signInAs(t, "resort");
    await owner.mutation(api.resorts.setDepositPercent, { depositPercent: 0 });
    const { tourist, stayId } = await requestStay(t);
    expect((await tourist.query(api.resorts.mine, {})).find((s) => s._id === stayId)).toMatchObject({ depositDue: false });
    vi.useFakeTimers({ now: Date.now() + 3 * DAY, toFake: ["Date"] });
    await t.mutation(internal.resorts.expireUnpaidStay, { resortBookingId: stayId });
    expect((await t.run(async (ctx) => await ctx.db.get("resortBookings", stayId)))!.status).toBe("confirmed");
    expect(await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId })).toMatchObject({ token: expect.any(String) });
  });
});

describe("audit 2026-12-23: people", () => {
  it("the data console hides the secret of a ride QR", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const ride = { vehicle: "tricycle" as const, tripType: "one_way" as const, from: "terminal", to: "patar" };
    const q = await tourist.query(api.rideRates.quote, { tenantSlug: "bolinao", ...ride });
    if (!q || "unavailable" in q) throw new Error("no quote");
    const bookingId = await tourist.mutation(api.bookings.createCharter, { ...ride, pickupAt: Date.now() + 3 * HOUR, expected: { rateVersion: q.rateVersion, settingsVersion: q.settingsVersion, total: q.total } });
    await t.run(async (ctx) => { await ctx.db.patch("bookings", bookingId, { qrSecret: "0123456789abcdef" }); });
    const admin = await signInAs(t, "superadmin");
    expect(JSON.stringify(await admin.query(api.data.record, { table: "bookings", id: bookingId }))).not.toContain("0123456789abcdef");
  });

  it("an admin who owns the place cannot complete its unscanned stay or decide its refund", async () => {
    const t = await seededBackend();
    const { tourist, stayId, resortId } = await requestStay(t);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const admin = await signInAs(t, "admin");
    await t.run(async (ctx) => {
      const me = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "admin")).unique())!;
      await ctx.db.patch("resorts", resortId, { ownerId: me._id });
    });
    const requestId = await tourist.mutation(api.stayRefunds.request, { resortBookingId: stayId, reason: "We cannot travel that day" });
    await expect(admin.mutation(api.stayRefunds.reject, { requestId, note: "No refund" })).rejects.toThrow(/own_payment/);
    await t.run(async (ctx) => { await ctx.db.patch("stayRefundRequests", requestId, { status: "rejected" }); });
    vi.useFakeTimers({ now: Date.now() + 8 * DAY, toFake: ["Date"] });
    await expect(admin.mutation(api.checkIns.completeUnscannedStay, { resortBookingId: stayId, note: "Guest confirmed" })).rejects.toThrow(/own_payment/);
  });
});
