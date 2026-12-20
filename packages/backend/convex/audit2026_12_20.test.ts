import { checkInQrText } from "@kadao/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

/** Audit 2026-12-20 of the check-in QR: the scan proves the tourist came, but a missed closing scan must not lock the partner's money. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

afterEach(() => vi.useRealTimers());

function atMiddayTomorrow() {
  const day = localDate(Date.now() + DAY);
  vi.useFakeTimers({ now: new Date(`${day}T12:00:00+08:00`).getTime(), toFake: ["Date"] });
}

function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

async function acceptedTour(t: TestBackend, startTime: string) {
  const tourist = await signInAs(t, "tourist");
  const guide = await signInAs(t, "guide01");
  const date = localDate(Date.now());
  const lorna = (await t.query(api.guides.list, { tenantSlug: "bolinao", onDate: date })).find((g) => g.name === "Lorna Castro")!;
  const tourId = await t.run(async (ctx) => {
    const marc = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    return await ctx.db.insert("guideBookings", {
      tenantId: marc.tenantId, guideId: lorna._id, touristId: marc._id, date, startTime, groupSize: 2,
      request: { kind: "hourly", hours: 1, photoAddOn: false }, quote: { lines: [], total: 0 }, note: "", status: "accepted",
    });
  });
  const qr = checkInQrText("tour", (await tourist.mutation(api.checkIns.myPass, { kind: "tour", bookingId: tourId }))!.token);
  return { tourist, guide, tourId, qr };
}

describe("audit 2026-12-20: check-in QR", () => {
  it("a checked-in stay whose guest left without the check-out scan can still be completed by the place after check-out day", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const { resortId, roomId } = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
      const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
      const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
      return { resortId: resort._id, roomId: room._id };
    });
    const stayId = await tourist.mutation(api.resorts.request, {
      resortId, roomId, checkIn: localDate(Date.now() + 2 * DAY), checkOut: localDate(Date.now() + 4 * DAY), guests: 2,
    });
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    const qr = checkInQrText("stay", (await tourist.mutation(api.checkIns.myPass, { kind: "stay", bookingId: stayId }))!.token);
    vi.useFakeTimers({ now: Date.now() + 2 * DAY, toFake: ["Date"] });
    await owner.mutation(api.checkIns.scan, { text: qr });
    // The guest left at dawn without showing the QR. The day after check-out, the place can still close the stay.
    vi.setSystemTime(Date.now() + 3 * DAY);
    await owner.mutation(api.resorts.completeStay, { resortBookingId: stayId });
    const stay = await t.run(async (ctx) => await ctx.db.get("resortBookings", stayId));
    expect(stay?.completedAt).toBeDefined();
  });

  it("a started tour whose end was never scanned can still be completed by the guide after the tour day", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const { guide, tourId, qr } = await acceptedTour(t, "09:00");
    await guide.mutation(api.checkIns.scan, { text: qr });
    vi.setSystemTime(Date.now() + DAY);
    await guide.mutation(api.guides.complete, { guideBookingId: tourId });
    const tour = await t.run(async (ctx) => await ctx.db.get("guideBookings", tourId));
    expect(tour?.status).toBe("completed");
  });

  it("a tourist cannot cancel a tour after the guide scanned its start", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const { tourist, guide, tourId, qr } = await acceptedTour(t, "15:00");
    await guide.mutation(api.checkIns.scan, { text: qr });
    await expect(tourist.mutation(api.guides.cancel, { guideBookingId: tourId })).rejects.toThrow(/cannot_cancel/);
  });

  it("a restaurant cannot record a no-show for a customer it scanned in", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "restaurant");
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const dish = mine.menu.find((i) => i.available)!;
    const orderId = await tourist.mutation(api.restaurantOrders.create, {
      restaurantId: mine.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty: 1 }],
    });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    const qr = checkInQrText("food", (await tourist.mutation(api.checkIns.myPass, { kind: "food", bookingId: orderId }))!.token);
    await owner.mutation(api.checkIns.scan, { text: qr });
    for (let i = 0; i < 2; i++) await owner.mutation(api.restaurantOrders.advance, { orderId });
    vi.setSystemTime(Date.now() + 4 * HOUR);
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" })).rejects.toThrow(/customer_checked_in/);
  });

  it("a never-scanned stay stays on the admin list however many finished stays the town has", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const admin = await signInAs(t, "admin");
    const { resortId, roomId } = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
      const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
      const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
      return { resortId: resort._id, roomId: room._id };
    });
    const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: localDate(Date.now() + 2 * DAY), checkOut: localDate(Date.now() + 3 * DAY), guests: 2 });
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" });
    // 250 earlier stays that were scanned and completed (they keep status "confirmed").
    await t.run(async (ctx) => {
      const base = (await ctx.db.get("resortBookings", stayId))!;
      const { _id, _creationTime, ...rest } = base;
      void _id; void _creationTime;
      for (let i = 0; i < 250; i++) {
        await ctx.db.insert("resortBookings", { ...rest, checkIn: localDate(Date.now() + DAY), checkOut: localDate(Date.now() + 2 * DAY), checkedInAt: Date.now(), completedAt: Date.now() });
      }
    });
    vi.useFakeTimers({ now: Date.now() + 5 * DAY, toFake: ["Date"] });
    const queue = await admin.query(api.checkIns.unscannedQueue, { today: localDate(Date.now()) });
    expect(queue.map((r) => r._id)).toContain(stayId);
  });

  it("a late dinner can still be scanned in after midnight", async () => {
    // 22:00 in Manila: the order is for 23:30, the customer arrives after midnight.
    const day = localDate(Date.now() + DAY);
    vi.useFakeTimers({ now: new Date(`${day}T22:00:00+08:00`).getTime(), toFake: ["Date"] });
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "restaurant");
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const dish = mine.menu.find((i) => i.available)!;
    const orderId = await tourist.mutation(api.restaurantOrders.create, {
      restaurantId: mine.restaurant._id, date: day, time: "23:30", pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty: 1 }],
    });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    const qr = checkInQrText("food", (await tourist.mutation(api.checkIns.myPass, { kind: "food", bookingId: orderId }))!.token);
    vi.setSystemTime(Date.now() + 2.5 * HOUR);
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "checked_in" });
  });

  it("a food order is scanned in only after the restaurant accepted it", async () => {
    atMiddayTomorrow();
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "restaurant");
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const dish = mine.menu.find((i) => i.available)!;
    const orderId = await tourist.mutation(api.restaurantOrders.create, {
      restaurantId: mine.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty: 1 }],
    });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    const qr = checkInQrText("food", (await tourist.mutation(api.checkIns.myPass, { kind: "food", bookingId: orderId }))!.token);
    await expect(owner.mutation(api.checkIns.scan, { text: qr })).rejects.toThrow(/check_in_not_open/);
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    expect(await owner.mutation(api.checkIns.scan, { text: qr })).toMatchObject({ step: "checked_in" });
  });
});
