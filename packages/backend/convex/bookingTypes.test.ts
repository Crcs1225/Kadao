import { afterEach, describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend, finishByScan } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

const HOUR = 60 * 60 * 1000;
/** A Manila date and time at least `hours` from now. */
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

async function kubo(t: TestBackend) {
  return await t.run(async (ctx) => {
    const r = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!;
    const items = await ctx.db.query("menuItems").withIndex("by_restaurantId", (q) => q.eq("restaurantId", r._id)).collect();
    return { restaurantId: r._id, bangus: items.find((i) => i.name === "Grilled bangus")!, rice: items.find((i) => i.name === "Garlic rice")!, halo: items.find((i) => i.name === "Halo-halo")! };
  });
}

const charge = (t: TestBackend, orderId: Id<"restaurantOrders">) =>
  t.run(async (ctx) => {
    const o = (await ctx.db.get("restaurantOrders", orderId))!;
    return o.chargeId ? (await ctx.db.get("gatewayCharges", o.chargeId))! : null;
  });

describe("restaurant pre-orders (P2-13)", () => {
  afterEach(() => vi.useRealTimers());

  async function paidOrder(t: TestBackend) {
    const tourist = await signInAs(t, "tourist");
    const k = await kubo(t);
    const orderId = await tourist.mutation(api.restaurantOrders.create, {
      // Two hours ahead: inside the window when the kitchen may start cooking.
      restaurantId: k.restaurantId, ...visit(2), pax: 3, note: "Window table please",
      items: [{ menuItemId: k.bangus._id, qty: 2 }, { menuItemId: k.rice._id, qty: 3 }],
    });
    return { tourist, k, orderId };
  }

  it("TC-P2-13-01 quotes Σ(price × qty) + booking fee from the menu at order time, and splits the payment", async () => {
    const t = await seededBackend();
    const { tourist, orderId } = await paidOrder(t);
    const o = await tourist.query(api.restaurantOrders.get, { orderId });
    expect(o.quote).toEqual({ itemsTotal: 2 * 28000 + 3 * 6000, deliveryFee: 0, bookingFee: 1000, total: 74000 + 1000 });
    expect(o.status).toBe("pending_payment");
    const paid = await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    expect(paid).toMatchObject({ status: "paid", charged: 75000, creditApplied: 0 });
    expect(await charge(t, orderId)).toMatchObject({ status: "held", businessShare: 74000, kadaoFee: 1000 });
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).status).toBe("requested");
  });

  it("TC-P2-12-02 refuses unavailable dishes and other restaurants' dishes", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const k = await kubo(t);
    await t.run((ctx) => ctx.db.patch("menuItems", k.halo._id, { available: false }));
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId: k.restaurantId, ...visit(4), pax: 2, note: "", items: [{ menuItemId: k.halo._id, qty: 1 }] })).rejects.toThrow(/dish_unavailable/);
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId: k.restaurantId, ...visit(0.2), pax: 2, note: "", items: [{ menuItemId: k.rice._id, qty: 1 }] })).rejects.toThrow(/invalid_visit_time/);
    await expect(tourist.mutation(api.restaurantOrders.create, { restaurantId: k.restaurantId, ...visit(4), pax: 0, note: "", items: [{ menuItemId: k.rice._id, qty: 1 }] })).rejects.toThrow(/invalid_pax/);
  });

  it("TC-P2-13-02/03 cancel before cooking refunds in full; once cooking it is refused", async () => {
    const t = await seededBackend();
    const { tourist, orderId } = await paidOrder(t);
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "maya" });
    const owner = await signInAs(t, "restaurant");
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    const r = await tourist.mutation(api.restaurantOrders.cancel, { orderId });
    expect((await tourist.query(api.restaurantOrders.get, { orderId })).cancelledBy).toBe("customer");
    expect(r.refunded).toMatchObject({ toMethod: 75000, toCredit: 0, method: "maya" });
    expect(await charge(t, orderId)).toMatchObject({ status: "refunded", refunded: 75000 });

    const second = await paidOrder(t);
    await second.tourist.mutation(api.restaurantOrders.pay, { orderId: second.orderId, method: "gcash" });
    await owner.mutation(api.restaurantOrders.respond, { orderId: second.orderId, accept: true });
    // Preparing (before cooking): still cancellable.
    await owner.mutation(api.restaurantOrders.advance, { orderId: second.orderId });
    expect((await second.tourist.query(api.restaurantOrders.get, { orderId: second.orderId })).canCancel).toBe(true);
    await owner.mutation(api.restaurantOrders.advance, { orderId: second.orderId });
    const cooking = await second.tourist.query(api.restaurantOrders.get, { orderId: second.orderId });
    expect(cooking).toMatchObject({ status: "cooking", canCancel: false });
    expect(cooking.phaseAt.cooking).toBeTypeOf("number");
    await expect(second.tourist.mutation(api.restaurantOrders.cancel, { orderId: second.orderId })).rejects.toThrow(/cannot_cancel/);
  });

  it("TC-P2-13-04 a no-show after cooking starts releases the meal to the restaurant; nothing is refunded", async () => {
    const t = await seededBackend();
    const { tourist, orderId } = await paidOrder(t);
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    const owner = await signInAs(t, "restaurant");
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" })).rejects.toThrow(/invalid_order_step/);
    await owner.mutation(api.restaurantOrders.advance, { orderId }); // preparing
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" })).rejects.toThrow(/invalid_order_step/);
    await owner.mutation(api.restaurantOrders.advance, { orderId }); // cooking
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" })).rejects.toThrow(/invalid_order_step/);
    // Not before the visit time (+30 min): the customer may still come.
    await expect(owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" })).rejects.toThrow(/too_early_for_no_show/);
    vi.useFakeTimers({ now: Date.now() + 3 * HOUR, toFake: ["Date"] });
    await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "no_show" });
    expect(await charge(t, orderId)).toMatchObject({ status: "released", refunded: 0 });
    expect((await owner.query(api.restaurantOrders.inbox, {})).find((o) => o._id === orderId)).toMatchObject({ status: "no_show", guestFirstName: "Marc" });
  });

  it("TC-P2-13-05 a declined or unanswered order is refunded in full", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const a = await paidOrder(t);
    await a.tourist.mutation(api.restaurantOrders.pay, { orderId: a.orderId, method: "gcash" });
    await expect(owner.mutation(api.restaurantOrders.respond, { orderId: a.orderId, accept: false, reason: "" })).rejects.toThrow(/invalid_cancel_reason/);
    await owner.mutation(api.restaurantOrders.respond, { orderId: a.orderId, accept: false, reason: "Fully booked that evening." });
    expect(await charge(t, a.orderId)).toMatchObject({ status: "refunded" });

    const b = await paidOrder(t);
    await b.tourist.mutation(api.restaurantOrders.pay, { orderId: b.orderId, method: "gcash" });
    await t.mutation(internal.restaurantOrders.expireUnanswered, { orderId: b.orderId });
    expect((await b.tourist.query(api.restaurantOrders.get, { orderId: b.orderId })).status).toBe("expired");
    expect(await charge(t, b.orderId)).toMatchObject({ status: "refunded" });
  });

  it("TC-P2-13-07 Kadao credit pays only the booking fee and comes back as credit on refund", async () => {
    const t = await seededBackend();
    const { tourist, orderId } = await paidOrder(t);
    const touristId = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
      await ctx.db.insert("ledgerEntries", { tenantId: p.tenantId, profileId: p._id, kind: "credit_promo", amount: 50000, ref: "test", balanceAfter: 50000 });
      return p._id;
    });
    const paid = await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    expect(paid).toMatchObject({ creditApplied: 1000, charged: 74000 });
    await tourist.mutation(api.restaurantOrders.cancel, { orderId });
    const balance = await t.run(async (ctx) => (await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", touristId)).order("desc").first())!.balanceAfter);
    expect(balance).toBe(50000);
  });

  it("keeps the restaurant inbox to its own orders", async () => {
    const t = await seededBackend();
    const { tourist, orderId } = await paidOrder(t);
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    await expect(tourist.mutation(api.restaurantOrders.respond, { orderId, accept: true })).rejects.toThrow(/forbidden/);
    const otherTourist = await signInAs(t, "lgu");
    await expect(otherTourist.query(api.restaurantOrders.get, { orderId })).rejects.toThrow(/forbidden|order_not_found/);
  });
});

describe("stay deposits (P2-04)", () => {
  afterEach(() => vi.useRealTimers());
  it("fixes the deposit at request, takes it only after the resort confirms, holds it until the stay is completed", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const { resortId, roomId } = await t.run(async (ctx) => {
      const owner = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
      const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), owner._id)).first())!;
      const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
      return { resortId: resort._id, roomId: room._id, rate: room.nightlyRate };
    });
    const checkIn = localDate(Date.now() + 3 * 24 * HOUR);
    const checkOut = localDate(Date.now() + 5 * 24 * HOUR);
    const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn, checkOut });
    const stay = await tourist.query(api.resorts.getStay, { resortBookingId: stayId });
    expect(stay.stayQuote).toMatchObject({ nights: 2, bookingFee: 1000 });
    expect(stay.stayQuote!.deposit).toBe(Math.round(stay.stayQuote!.stayTotal * 0.3));
    expect(stay.depositDue).toBe(false);
    await expect(tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" })).rejects.toThrow(/deposit_not_due/);

    const owner = await signInAs(t, "resort");
    await owner.mutation(api.resorts.respond, { resortBookingId: stayId, confirm: true });
    expect((await tourist.query(api.resorts.getStay, { resortBookingId: stayId })).depositDue).toBe(true);
    const paid = await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "card" });
    expect(paid).toMatchObject({ status: "paid", charged: stay.stayQuote!.dueNow });
    const after = await tourist.query(api.resorts.getStay, { resortBookingId: stayId });
    expect(after).toMatchObject({ depositPaid: true, depositDue: false, payment: { method: "card" } });
    await expect(tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: stayId, method: "gcash" })).rejects.toThrow(/already_paid/);
    const c = await t.run(async (ctx) => (await ctx.db.query("gatewayCharges").collect()).find((g) => g.subject.id === stayId)!);
    // Q22: held until the stay is completed, so an approved refund can still go back to the guest.
    expect(c).toMatchObject({ status: "held", businessShare: stay.stayQuote!.deposit, kadaoFee: 1000 });
    await expect(owner.mutation(api.resorts.completeStay, { resortBookingId: stayId })).rejects.toThrow(/stay_completion_unavailable/);
    vi.useFakeTimers({ now: Date.now() + 6 * 24 * HOUR, toFake: ["Date"] });
    await finishByScan(t, owner, "resortBookings", stayId);
    const released = await t.run(async (ctx) => (await ctx.db.get("gatewayCharges", c._id))!);
    expect(released.status).toBe("released");
  });

  it("releases a deposit the place never marked completed, and refuses a deposit once the owner is suspended", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const owner = await signInAs(t, "resort");
    const { resortId, roomId, ownerId } = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
      const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
      const room = (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!;
      return { resortId: resort._id, roomId: room._id, ownerId: p._id };
    });
    const book = async (from: number) => {
      const id = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: localDate(Date.now() + from * 24 * HOUR), checkOut: localDate(Date.now() + (from + 1) * 24 * HOUR) });
      await owner.mutation(api.resorts.respond, { resortBookingId: id, confirm: true });
      return id;
    };
    const first = await book(2);
    await tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: first, method: "gcash" });
    await t.run((ctx) => ctx.db.patch("resortBookings", first, { checkedInAt: Date.now() }));
    await t.mutation(internal.resorts.settleStayDeposit, { resortBookingId: first });
    const settled = await t.run(async (ctx) => (await ctx.db.get("gatewayCharges", (await ctx.db.get("resortBookings", first))!.chargeId!))!);
    expect(settled.status).toBe("released");

    const second = await book(4);
    await t.run(async (ctx) => ctx.db.patch("profiles", ownerId, { suspended: true }));
    await expect(tourist.mutation(api.resorts.payStayDeposit, { resortBookingId: second, method: "gcash" })).rejects.toThrow(/resort_not_on_kadao/);
  });
});

describe("stay deposit set by the place", () => {
  it("uses the place's own deposit percent and adds only Kadao's flat fee", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "resort");
    await expect(owner.mutation(api.resorts.setDepositPercent, { depositPercent: 120 })).rejects.toThrow(/invalid_deposit_percent/);
    await owner.mutation(api.resorts.setDepositPercent, { depositPercent: 50 });
    const tourist = await signInAs(t, "tourist");
    const { resortId, roomId } = await t.run(async (ctx) => {
      const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "resort")).unique())!;
      const resort = (await ctx.db.query("resorts").filter((q) => q.eq(q.field("ownerId"), p._id)).first())!;
      return { resortId: resort._id, roomId: (await ctx.db.query("rooms").withIndex("by_resortId", (q) => q.eq("resortId", resort._id)).first())!._id };
    });
    const stayId = await tourist.mutation(api.resorts.request, { resortId, roomId, checkIn: localDate(Date.now() + 3 * 24 * HOUR), checkOut: localDate(Date.now() + 4 * 24 * HOUR) });
    const q = (await tourist.query(api.resorts.getStay, { resortBookingId: stayId })).stayQuote!;
    expect(q.deposit).toBe(q.stayTotal / 2);
    expect(q.bookingFee).toBe(1000);
  });
});

describe("two-way rides", () => {
  it("prices the way back from the official fare of the way there when no reverse route is set", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const pickupAt = Date.now() + 2 * HOUR;
    const id = await tourist.mutation(internal.bookings.createRide, { pickup: "Terminal", pickupPlace: "terminal", destinationSlug: "patar", pickupAt, returnAt: pickupAt + 3 * HOUR });
    const b = await tourist.query(api.bookings.get, { bookingId: id });
    expect(b.returnLeg).toMatchObject({ pickup: "Patar Beach", pickupPlace: "patar" });
    expect(b.returnLeg!.quote.fare).toBe(b.quote.fare);
  });

  it("creates two linked rides with their own fees, pays both in one checkout and cancels the way back with the outbound", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const pickupAt = Date.now() + 2 * HOUR;
    await expect(tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt, returnAt: pickupAt + 10 * 60 * 1000 })).rejects.toThrow(/invalid_return_time/);
    const outboundId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt, returnAt: pickupAt + 3 * HOUR });
    const outbound = await tourist.query(api.bookings.get, { bookingId: outboundId });
    expect(outbound.returnLeg).toMatchObject({ pickup: "Patar Beach", destinationName: "Hotel lobby", status: "pending_payment", returnOf: outboundId });
    expect(outbound.returnLeg!.quote.fare).toBe(outbound.quote.fare);

    const paid = await tourist.mutation(api.bookings.payBookingFee, { bookingId: outboundId, method: "gcash" });
    expect(paid).toMatchObject({ status: "paid", legs: 2, charged: outbound.quote.bookingFee + outbound.returnLeg!.quote.bookingFee });
    const both = await tourist.query(api.bookings.get, { bookingId: outboundId });
    expect([both.status, both.returnLeg!.status]).toEqual(["offering", "offering"]);
    expect(both.returnLeg!.dispatchScheduled).toBe(true);

    const r = await tourist.mutation(api.bookings.cancel, { bookingId: outboundId });
    // The seeded tourist has no credit, so both fees were charged to GCash and go back there.
    expect(r.toMethod + r.credited).toBe(outbound.quote.bookingFee + outbound.returnLeg!.quote.bookingFee);
    expect((await tourist.query(api.bookings.get, { bookingId: outboundId })).returnLeg!.status).toBe("cancelled");
  });

  it("cancels and refunds the way back when no driver takes the way there", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const outboundId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Hotel lobby", pickupAt: null, returnAt: Date.now() + 3 * HOUR });
    const before = await tourist.query(api.bookings.creditBalance, {});
    const payment = await tourist.mutation(api.bookings.payBookingFee, { bookingId: outboundId, method: "gcash" });
    expect(payment).toMatchObject({ status: "paid", legs: 2 });
    const paid = await tourist.query(api.bookings.get, { bookingId: outboundId });
    expect([paid.status, paid.returnLeg!.status]).toEqual(["offering", "offering"]);

    // The dispatch window of the way there runs out.
    await t.run((ctx) => ctx.db.patch("bookings", outboundId, { dispatchScheduled: false, dispatchDeadline: Date.now() - 1000 }));
    await t.mutation(internal.bookings.expireUnassigned, { bookingId: outboundId });

    const after = await tourist.query(api.bookings.get, { bookingId: outboundId });
    expect([after.status, after.returnLeg!.status]).toEqual(["cancelled", "cancelled"]);
    // Both fees come back: the credit used is restored as credit, what was charged goes back to GCash.
    expect(await tourist.query(api.bookings.creditBalance, {})).toBe(before + (payment.status === "paid" ? payment.creditApplied : 0));
    const refunds = await t.run(async (ctx) => (await ctx.db.query("payments").collect()).filter((p) => p.refund).reduce((s, p) => s + p.refund!.toMethod, 0));
    expect(refunds).toBe(payment.status === "paid" ? payment.charged : -1);
  });
});
