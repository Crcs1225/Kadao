import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, signUpTourist, type TestBackend } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

/**
 * End-to-end journeys for a stay and a restaurant pre-order, from the tourist's request through
 * payment to the owner closing it, with the attacks a real user could try at each step:
 * another tourist or another business acting on it, paying twice, replaying a request, and
 * moving money at the wrong time.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

async function chargeFor(t: TestBackend, subjectId: string) {
  return await t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).find((c) => c.subject.id === subjectId) ?? null);
}

async function chargesFor(t: TestBackend, subjectId: string) {
  return await t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).filter((c) => c.subject.id === subjectId));
}

afterEach(() => vi.useRealTimers());

describe("end to end: a stay at a resort", () => {
  it("request → confirm → deposit (once) → held → completed → released, and nobody else can touch it", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const stranger = await signUpTourist(t, "stranger@example.com");
    const owner = await signInAs(t, "resort");
    const otherBusiness = await signInAs(t, "restaurant");
    const { resortId, roomId } = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
      const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
      const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
      return { resortId: resort._id, roomId: room._id };
    });
    const checkIn = localDate(Date.now() + 2 * DAY);
    const checkOut = localDate(Date.now() + 4 * DAY);

    // The price is the server's: a client sending a different total is refused.
    await expect(tourist.mutation(api.resorts.request, { resortId, roomId, checkIn, checkOut, expectedTotal: 1 })).rejects.toThrow(/stay_price_changed/);
    // A replayed request (same idempotency key) creates one stay, not two.
    const key = "stay-request-key-000001";
    const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn, checkOut, guests: 2, idempotencyKey: key });
    expect(await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn, checkOut, guests: 2, idempotencyKey: key })).toBe(stayId);
    expect((await tourist.query(api.resorts.mine, {})).filter((s) => s._id === stayId)).toHaveLength(1);

    // Only the guest sees or pays it; only its own place answers it.
    await expect(stranger.query(api.resorts.getStay, { resortBookingId: stayId })).rejects.toThrow(/stay_not_found/);
    await expect(otherBusiness.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true })).rejects.toThrow();
    await expect(tourist.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true })).rejects.toThrow();
    await expect(tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" })).rejects.toThrow(/deposit_not_due/);

    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
    await expect(owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: false })).rejects.toThrow(/already_answered/);
    await expect(stranger.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" })).rejects.toThrow(/stay_not_found/);

    // A failed payment leaves nothing behind; then it is paid exactly once.
    expect(await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash", simulateFailure: true })).toEqual({ status: "failed" });
    expect(await chargesFor(t, stayId)).toHaveLength(0);
    expect(await tourist.query(api.receipts.get, { kind: "stay", transactionId: stayId })).toBeNull();
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "maya" });
    const stayCharge = (await chargeFor(t, stayId))!;
    expect(await tourist.query(api.receipts.get, { kind: "stay", transactionId: stayId })).toMatchObject({
      title: "Stay deposit receipt", amount: stayCharge.charged + stayCharge.creditApplied, reference: stayCharge.reference,
    });
    expect(await stranger.query(api.receipts.get, { kind: "stay", transactionId: stayId })).toBeNull();
    await expect(tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "maya" })).rejects.toThrow(/already_paid/);
    expect(await chargesFor(t, stayId)).toHaveLength(1);
    expect(await chargeFor(t, stayId)).toMatchObject({ status: "held" });

    // Paid: the guest can no longer cancel alone (Q22: refunds go through the admin).
    await expect(tourist.mutation(api.resorts.cancelStay, { resortBookingId: stayId })).rejects.toThrow(/stay_deposit_paid/);
    // Not completed before check-out; another business cannot complete it.
    await expect(owner.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow(/stay_completion_unavailable/);
    vi.useFakeTimers({ now: Date.now() + 5 * DAY, toFake: ["Date"] });
    await expect(otherBusiness.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow();
    await owner.mutation(api.resorts.completeStay, { resortBookingId: stayId });
    expect(await chargeFor(t, stayId)).toMatchObject({ status: "released" });
    // Completing twice changes nothing.
    await owner.mutation(api.resorts.completeStay, { resortBookingId: stayId });
    expect(await chargesFor(t, stayId)).toHaveLength(1);
  });

  it("an unpaid confirmed stay can be cancelled by the guest, and a declined one cannot be paid", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const { resortId, roomId } = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
      const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
      return { resortId: resort._id, roomId: (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id };
    });
    const dates = (from: number) => ({ checkIn: localDate(Date.now() + from * DAY), checkOut: localDate(Date.now() + (from + 1) * DAY) });
    const kept = await tourist.mutation(api.resorts.request, { resortId, roomId, ...dates(3) });
    await owner.mutation(api.resorts.respond, { resortBookingId: kept, confirm: true });
    await tourist.mutation(api.resorts.cancelStay, { resortBookingId: kept });
    await expect(tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: kept, method: "gcash" })).rejects.toThrow(/deposit_not_due/);

    const declined = await tourist.mutation(api.resorts.request, { resortId, roomId, ...dates(5) });
    await owner.mutation(api.resorts.respond, { resortBookingId: declined, confirm: false });
    await expect(tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: declined, method: "gcash" })).rejects.toThrow(/deposit_not_due/);
    // A past check-in date is refused.
    await expect(tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: localDate(Date.now() - DAY), checkOut: localDate(Date.now() + DAY) })).rejects.toThrow(/invalid_dates/);
  });
});

describe("end to end: a restaurant pre-order", () => {
  async function setup() {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const stranger = await signUpTourist(t, "stranger@example.com");
    const owner = await signInAs(t, "restaurant");
    const otherOwner = await signInAs(t, "venue");
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const dish = mine.menu.find((i) => i.available)!;
    return { t, tourist, stranger, owner, otherOwner, restaurantId: mine.restaurant._id, dish };
  }

  it("order → pay (once) → accept → cook → ready → served, with every outsider refused", async () => {
    const { t, tourist, stranger, owner, otherOwner, restaurantId, dish } = await setup();
    const key = "order-create-key-000001";
    const order = { restaurantId, ...visit(2), pax: 2, note: "", items: [{ menuItemId: dish._id, qty: 2 }], idempotencyKey: key };
    const orderId = await tourist.mutation(api.restaurantOrders.create, order);
    expect(await tourist.mutation(api.restaurantOrders.create, order)).toBe(orderId);
    // The total is the menu's, whatever the client thinks.
    const o = await tourist.query(api.restaurantOrders.get, { orderId });
    expect(o.quote.itemsTotal).toBe(dish.price * 2);

    await expect(stranger.query(api.restaurantOrders.get, { orderId })).rejects.toThrow(/order_not_found/);
    await expect(stranger.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" })).rejects.toThrow(/order_not_found/);
    await expect(stranger.mutation(api.restaurantOrders.cancel, { orderId })).rejects.toThrow(/order_not_found/);

    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash", idempotencyKey: "order-pay-key-00000001" });
    // A replayed payment returns the first result; a fresh second payment is refused.
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash", idempotencyKey: "order-pay-key-00000001" });
    await expect(tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" })).rejects.toThrow(/already_paid/);
    expect(await chargesFor(t, orderId)).toHaveLength(1);

    // Another restaurant and the tourist cannot run this kitchen.
    await expect(otherOwner.mutation(api.restaurantOrders.respond, { orderId, accept: true })).rejects.toThrow(/order_not_found/);
    await expect(tourist.mutation(api.restaurantOrders.respond, { orderId, accept: true })).rejects.toThrow();
    expect((await otherOwner.query(api.restaurantOrders.inbox, {})).some((x) => x._id === orderId)).toBe(false);

    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    await expect(otherOwner.mutation(api.restaurantOrders.advance, { orderId })).rejects.toThrow(/order_not_found/);
    await owner.mutation(api.restaurantOrders.advance, { orderId }); // preparing
    await owner.mutation(api.restaurantOrders.advance, { orderId }); // cooking
    await expect(tourist.mutation(api.restaurantOrders.cancel, { orderId })).rejects.toThrow(/cannot_cancel/);
    await expect(otherOwner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" })).rejects.toThrow(/order_not_found/);
    await owner.mutation(api.restaurantOrders.advance, { orderId }); // ready
    await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" });
    expect(await chargeFor(t, orderId)).toMatchObject({ status: "released", refunded: 0 });
    // Closed orders stay closed.
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" })).rejects.toThrow(/invalid_order_step/);
    await expect(tourist.mutation(api.restaurantOrders.cancel, { orderId })).rejects.toThrow(/cannot_cancel/);
  });

  it("the kitchen cannot lock in an order early: no cooking until 3 hours before, no no-show before the visit", async () => {
    const { t, tourist, owner, restaurantId, dish } = await setup();
    const orderId = await tourist.mutation(api.restaurantOrders.create, { restaurantId, ...visit(26), pax: 1, note: "", items: [{ menuItemId: dish._id, qty: 1 }] });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "maya" });
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    await owner.mutation(api.restaurantOrders.advance, { orderId }); // preparing is fine
    await expect(owner.mutation(api.restaurantOrders.advance, { orderId })).rejects.toThrow(/too_early_to_cook/);
    // So the customer can still cancel, with a full refund.
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).canCancel).toBe(true);
    await tourist.mutation(api.restaurantOrders.cancel, { orderId });
    expect(await chargeFor(t, orderId)).toMatchObject({ status: "refunded" });

    const late = await tourist.mutation(api.restaurantOrders.create, { restaurantId, ...visit(2), pax: 1, note: "", items: [{ menuItemId: dish._id, qty: 1 }] });
    await tourist.mutation(api.restaurantOrders.pay, { orderId: late, method: "maya" });
    await owner.mutation(api.restaurantOrders.respond, { orderId: late, accept: true });
    await owner.mutation(api.restaurantOrders.advance, { orderId: late });
    await owner.mutation(api.restaurantOrders.advance, { orderId: late }); // cooking: within 3 hours
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId: late, outcome: "no_show" })).rejects.toThrow(/too_early_for_no_show/);
    vi.useFakeTimers({ now: Date.now() + 3 * HOUR, toFake: ["Date"] });
    await owner.mutation(api.restaurantOrders.complete, { orderId: late, outcome: "no_show" });
    expect(await chargeFor(t, late)).toMatchObject({ status: "released" });
  });

  it("refuses orders at a restaurant that is not listed, and dishes from another restaurant", async () => {
    const { t, tourist, otherOwner, restaurantId, dish } = await setup();
    const pavilion = (await otherOwner.query(api.restaurants.mine, {}))!;
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId: pavilion.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment: "pickup", items: [{ menuItemId: dish._id, qty: 1 }] }))
      .rejects.toThrow(/dish_unavailable/);
    await t.run(async (ctx) => ctx.db.patch("restaurants", restaurantId, { status: "pending" }));
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId, ...visit(2), pax: 1, note: "", items: [{ menuItemId: dish._id, qty: 1 }] }))
      .rejects.toThrow(/restaurant_not_found/);
  });
});
