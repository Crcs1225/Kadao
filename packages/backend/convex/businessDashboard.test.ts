import { describe, expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";
import { seedTouristShowcase } from "./seed";

const HOUR = 60 * 60 * 1000;
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

describe("business dashboards (overview)", () => {
  it("shows the restaurant a new paid order to answer and holds its share, never Kadao's fee", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "restaurant");
    const tourist = await signInAs(t, "tourist");
    const today = localDate(Date.now());
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const before = (await owner.query(api.businessDashboard.restaurant, { today }))!;
    expect(before.restaurant._id).toBe(mine.restaurant._id);
    expect(before.takings.byDay).toHaveLength(7);
    expect(before.takings.byDay.at(-1)!.date).toBe(today);

    const dish = mine.menu.find((i) => i.available)!;
    const orderId = await tourist.mutation(api.restaurantOrders.create, {
      restaurantId: mine.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment: "dine_in",
      items: [{ menuItemId: dish._id, qty: 2 }],
    });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    const order = await tourist.query(api.restaurantOrders.get, { orderId });

    const after = (await owner.query(api.businessDashboard.restaurant, { today }))!;
    expect(after.counts.needsReply).toBe(before.counts.needsReply + 1);
    expect(after.needsReply.some((o) => o._id === orderId)).toBe(true);
    const share = order.quote.total - order.quote.bookingFee;
    expect(after.takings.held).toBe(before.takings.held + share);
    expect(after.takings.byDay.at(-1)!.amount).toBe(before.takings.byDay.at(-1)!.amount);

    // Once served, the share is released and counts as earned today.
    await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
    for (let i = 0; i < 3; i++) await owner.mutation(api.restaurantOrders.advance, { orderId });
    await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" });
    const served = (await owner.query(api.businessDashboard.restaurant, { today }))!;
    expect(served.takings.held).toBe(before.takings.held);
    expect(served.takings.released).toBe(before.takings.released + share);
    expect(served.takings.byDay.at(-1)).toMatchObject({ count: before.takings.byDay.at(-1)!.count + 1, amount: before.takings.byDay.at(-1)!.amount + share });
    expect(served.counts.servedToday).toBe(before.counts.servedToday + (order.date === today ? 1 : 0));
  });

  it("shows the resort its rooms, setup steps and what needs an answer", async () => {
    const t = await seededBackend();
    const owner = await signInAs(t, "resort");
    const today = localDate(Date.now());
    const d = (await owner.query(api.businessDashboard.resort, { today }))!;
    expect(d.counts.units).toBeGreaterThan(0);
    expect(d.setup.map((s) => s.key)).toEqual(["permit", "photos", "rooms", "location", "deposit"]);
    expect(d.takings.byDay).toHaveLength(7);
    expect(d.counts.needsReply).toBeGreaterThanOrEqual(d.needsReply.length);
  });

  it("is only for the owner of that kind of business, and ignores a bad date", async () => {
    const t = await seededBackend();
    const tourist = await signInAs(t, "tourist");
    const today = localDate(Date.now());
    await expect(tourist.query(api.businessDashboard.restaurant, { today })).rejects.toThrow();
    await expect(tourist.query(api.businessDashboard.resort, { today })).rejects.toThrow();
    const resortOwner = await signInAs(t, "resort");
    await expect(resortOwner.query(api.businessDashboard.restaurant, { today })).rejects.toThrow();
    expect(await resortOwner.query(api.businessDashboard.resort, { today: "yesterday" })).toBeNull();
  });

  it("the demo showcase fills both dashboards with a week of history", async () => {
    const t = await seededBackend();
    await t.run((ctx) => seedTouristShowcase(ctx));
    const today = localDate(Date.now());
    const r = (await (await signInAs(t, "restaurant")).query(api.businessDashboard.restaurant, { today }))!;
    expect(r.counts.needsReply).toBeGreaterThanOrEqual(1);
    expect(r.counts.eventInquiries).toBe(1);
    expect(r.takings.byDay.filter((d) => d.count > 0).length).toBeGreaterThanOrEqual(5);
    const s = (await (await signInAs(t, "resort")).query(api.businessDashboard.resort, { today }))!;
    expect(s.counts).toMatchObject({ needsReply: 2, staysTonight: 1 });
    expect(s.takings.held).toBeGreaterThan(0);
    expect(s.takings.byDay.reduce((n, d) => n + d.count, 0)).toBe(3);
  });
});
