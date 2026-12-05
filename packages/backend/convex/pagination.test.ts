import { expect, it } from "vitest";

import { seededBackend, signInAs } from "../test/helpers";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { localDate } from "./lib/time";

/** Growing lists come in pages (newest first) instead of a fixed cap. */

const HOUR = 60 * 60 * 1000;
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}
const first = (n: number) => ({ paginationOpts: { numItems: n, cursor: null } });

it("restaurant orders page by group with counts, newest first, and continue with the cursor", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  const tourist = await signInAs(t, "tourist");
  const mine = (await owner.query(api.restaurants.mine, {}))!;
  const dish = mine.menu.find((i) => i.available)!;
  const before = await owner.query(api.restaurantOrders.inboxCounts, {});
  const ids: Id<"restaurantOrders">[] = [];
  for (let i = 0; i < 3; i++) {
    const orderId = await tourist.mutation(api.restaurantOrders.create, { restaurantId: mine.restaurant._id, ...visit(2 + i), pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty: 1 }] });
    await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
    ids.push(orderId);
  }
  expect((await owner.query(api.restaurantOrders.inboxCounts, {})).new).toBe(before.new + 3);
  const p1 = await owner.query(api.restaurantOrders.inboxPage, { group: "new", ...first(2) });
  expect(p1.page.map((o) => o._id)).toEqual([ids[2], ids[1]]);
  const p2 = await owner.query(api.restaurantOrders.inboxPage, { group: "new", paginationOpts: { numItems: 2, cursor: p1.continueCursor } });
  expect(p2.page[0]!._id).toBe(ids[0]);
  expect((await owner.query(api.restaurantOrders.inboxPage, { group: "active", ...first(25) })).page.some((o) => ids.includes(o._id))).toBe(false);
  await expect(tourist.query(api.restaurantOrders.inboxPage, { group: "new", ...first(5) })).rejects.toThrow(/forbidden/);
});

it("event inquiries page into new and answered", async () => {
  const t = await seededBackend();
  const owner = await signInAs(t, "restaurant");
  const tourist = await signInAs(t, "tourist");
  const today = localDate(Date.now());
  const r = (await owner.query(api.restaurants.mine, {}))!.restaurant;
  expect(r.acceptsEvents).toBe(true);
  const eventId = await tourist.mutation(api.restaurantEvents.request, { restaurantId: r._id, date: localDate(Date.now() + 10 * 24 * HOUR), time: "18:00", guests: 4, occasion: "Birthday dinner", message: "" });
  expect((await owner.query(api.restaurantEvents.inboxPage, { today, open: true, ...first(10) })).page.map((e) => e._id)).toContain(eventId);
  await owner.mutation(api.restaurantEvents.answer, { eventId, accept: false, reply: "Fully booked that night." });
  expect((await owner.query(api.restaurantEvents.inboxPage, { today, open: true, ...first(10) })).page.map((e) => e._id)).not.toContain(eventId);
  expect((await owner.query(api.restaurantEvents.inboxPage, { today, open: false, ...first(10) })).page.map((e) => e._id)).toContain(eventId);
});

it("the wallet history pages, newest first", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    for (let i = 1; i <= 3; i++) await ctx.db.insert("ledgerEntries", { tenantId: p.tenantId, profileId: p._id, kind: "credit_promo", amount: i * 100, ref: `promo-${i}`, balanceAfter: i * 1000 });
  });
  const p1 = await tourist.query(api.refunds.historyPage, first(2));
  expect(p1.page.map((e) => e.amount)).toEqual([300, 200]);
  expect(p1.isDone).toBe(false);
});

it("decided stay refunds page by status, for the admin only", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const page = await admin.query(api.stayRefunds.decidedPage, { status: "approved", ...first(10) });
  expect(Array.isArray(page.page)).toBe(true);
  await expect((await signInAs(t, "tourist")).query(api.stayRefunds.decidedPage, { status: "approved", ...first(10) })).rejects.toThrow(/forbidden/);
});
