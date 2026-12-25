import { expect, it } from "vitest";

import { seededBackend } from "../test/helpers";
import type { Doc } from "./_generated/dataModel";
import { endOrder, type OrderEnding } from "./lib/endOrder";

/** ADR 0010: each way a pre-order ends does all of its steps: money, status, rider link, notice, strike. */
type Row = { ending: OrderEnding; status: Doc<"restaurantOrders">["status"]; money: "refunded" | "released"; by?: string; strike?: string; toCustomer: RegExp | null };

const ENDINGS: Row[] = [
  { ending: { how: "cancelled_by_customer" }, status: "cancelled", money: "refunded", by: "customer", toCustomer: null },
  { ending: { how: "declined", reason: "Fully booked" }, status: "declined", money: "refunded", toCustomer: /Pre-order declined/ },
  { ending: { how: "not_answered" }, status: "expired", money: "refunded", strike: "no_answer", toCustomer: /not answered/ },
  { ending: { how: "cancelled_by_restaurant", reason: "The gas ran out", actorId: "" as never }, status: "cancelled", money: "refunded", by: "restaurant", strike: "cancelled", toCustomer: /restaurant cancelled/ },
  { ending: { how: "not_finished" }, status: "cancelled", money: "refunded", by: "kadao", strike: "not_fulfilled", toCustomer: /refunded/ },
  { ending: { how: "served" }, status: "served", money: "released", toCustomer: /Enjoy your meal/ },
  { ending: { how: "no_show" }, status: "no_show", money: "released", toCustomer: /no-show/ },
];

it.each(ENDINGS)("$ending.how: money, status, rider link, notice and strike", async ({ ending, status, money, by, strike, toCustomer }) => {
  const t = await seededBackend();
  const result = await t.run(async (ctx) => {
    const r = (await ctx.db.query("restaurants").filter((q) => q.eq(q.field("name"), "Kubo sa Dagat")).first())!;
    const tourist = (await ctx.db.query("profiles").filter((q) => q.eq(q.field("activeRole"), "tourist")).first())!;
    const orderId = await ctx.db.insert("restaurantOrders", {
      tenantId: r.tenantId, restaurantId: r._id, touristId: tourist._id, date: "2026-12-26", time: "12:00", pax: 2, note: "", items: [], code: "R-ENDING",
      quote: { itemsTotal: 50000, deliveryFee: 0, bookingFee: 0, total: 50000 }, status: "requested", riderToken: "a".repeat(36),
    });
    const chargeId = await ctx.db.insert("gatewayCharges", {
      tenantId: r.tenantId, profileId: tourist._id, subject: { kind: "restaurantOrder", id: orderId }, business: { kind: "restaurant", id: r._id },
      method: "gcash", businessShare: 50000, kadaoFee: 0, charged: 50000, creditApplied: 0, status: "held", refunded: 0, reference: "TEST-ENDING",
    });
    await ctx.db.patch("restaurantOrders", orderId, { chargeId });
    await ctx.db.insert("liveRiderLocations", { orderId, lat: 16.38, lng: 119.89, at: Date.now() });
    await endOrder(ctx, (await ctx.db.get("restaurantOrders", orderId))!, ending.how === "cancelled_by_restaurant" ? { ...ending, actorId: r.ownerId! } : ending);
    return {
      order: (await ctx.db.get("restaurantOrders", orderId))!,
      charge: (await ctx.db.get("gatewayCharges", chargeId))!,
      points: (await ctx.db.query("liveRiderLocations").collect()).length,
      strikes: (await ctx.db.query("partnerStrikes").collect()).filter((s) => s.booking === `restaurantOrders:${orderId}`).map((s) => s.type),
      titles: (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", tourist._id)).collect()).map((n) => n.title).filter((title) => toCustomer?.test(title)),
    };
  });
  expect(result.order.status).toBe(status);
  expect(result.order.cancelledBy).toBe(by);
  expect(result.order.riderToken).toBeUndefined();
  expect(result.points).toBe(0);
  expect(result.charge.status).toBe(money);
  expect(result.strikes).toEqual(strike ? [strike] : []);
  expect(result.titles).toHaveLength(toCustomer ? 1 : 0);
});
