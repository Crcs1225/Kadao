import { describe, expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api } from "./_generated/api";
import { localDate } from "./lib/time";

/** P2-15 restaurant payouts and statements. */

const HOUR = 60 * 60 * 1000;
function visit(hours: number) {
  const at = Date.now() + hours * HOUR;
  const manila = new Date(at + 8 * HOUR);
  return { date: localDate(at), time: `${String(manila.getUTCHours()).padStart(2, "0")}:${String(manila.getUTCMinutes()).padStart(2, "0")}` };
}

async function serve(t: TestBackend, qty: number) {
  const owner = await signInAs(t, "restaurant");
  const tourist = await signInAs(t, "tourist");
  const mine = (await owner.query(api.restaurants.mine, {}))!;
  const dish = mine.menu.find((i) => i.available)!;
  const orderId = await tourist.mutation(api.restaurantOrders.create, {
    restaurantId: mine.restaurant._id, ...visit(2), pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: dish._id, qty }],
  });
  await tourist.mutation(api.restaurantOrders.pay, { orderId, method: "gcash" });
  await owner.mutation(api.restaurantOrders.respond, { orderId, accept: true });
  for (let i = 0; i < 3; i++) await owner.mutation(api.restaurantOrders.advance, { orderId });
  await owner.mutation(api.restaurantOrders.complete, { orderId, outcome: "served" });
  return { owner, tourist, orderId, itemsTotal: (await tourist.query(api.restaurantOrders.get, { orderId })).quote.itemsTotal, restaurantId: mine.restaurant._id };
}

const account = { method: "gcash" as const, accountName: "Kubo sa Dagat", accountNumber: "09171234567" };

describe("P2-15 restaurant payouts and statements", () => {
  it("TC-P2-15-01 three served orders and one approved refund: pending = Σ items totals − refund, and it balances", async () => {
    const t = await seededBackend();
    const base = (await (await signInAs(t, "restaurant")).query(api.payouts.mine, {})).totals;
    const a = await serve(t, 1);
    const b = await serve(t, 2);
    const c = await serve(t, 3);
    // An unserved paid order is held, not earned.
    const owner = a.owner;
    const mine = (await owner.query(api.restaurants.mine, {}))!;
    const held = await a.tourist.mutation(api.restaurantOrders.create, { restaurantId: mine.restaurant._id, ...visit(3), pax: 1, note: "", fulfillment: "dine_in", items: [{ menuItemId: mine.menu.find((i) => i.available)!._id, qty: 1 }] });
    await a.tourist.mutation(api.restaurantOrders.pay, { orderId: held, method: "maya" });

    const photo = await b.tourist.action(api.media.upload, { purpose: "restaurant_claim", mime: "image/jpeg", bytes: Uint8Array.of(255, 216, 255).buffer });
    const claimId = await b.tourist.mutation(api.restaurantClaims.file, { orderId: b.orderId, reason: "missing_item", details: "One plate never came.", amount: 5000, photos: [photo] });
    await owner.mutation(api.restaurantClaims.answer, { claimId, kind: "refund", note: "", photos: [] });

    const s = await owner.query(api.payouts.mine, {});
    const items = a.itemsTotal + b.itemsTotal + c.itemsTotal;
    // The demo seed already has sample sales: compare with where it started.
    expect(s.totals).toMatchObject({ earned: base.earned + items, deductions: base.deductions + 5000, paidOut: base.paidOut, pending: base.pending + items - 5000, reconciles: true });
    expect(s.totals.held).toBeGreaterThan(base.held);
    const lines = (await owner.query(api.payouts.linesPage, { paginationOpts: { numItems: 50, cursor: null } })).page;
    expect(lines.filter((l) => l.deducted === 5000)).toHaveLength(1);
    expect(s.pendingDeductions).toEqual([expect.objectContaining({ amount: 5000 })]);
  });

  it("a payout sends what is pending, takes the refunds owed, links every order and is audited", async () => {
    const t = await seededBackend();
    const base = (await (await signInAs(t, "restaurant")).query(api.payouts.mine, {})).totals;
    const a = await serve(t, 2);
    const admin = await signInAs(t, "admin");
    await expect(admin.mutation(api.payouts.send, { restaurantId: a.restaurantId })).rejects.toThrow(/no_payout_account/);
    await a.owner.mutation(api.payouts.setAccount, { account });

    const row = (await admin.query(api.payouts.overview, {})).find((r) => r._id === a.restaurantId)!;
    expect(row).toMatchObject({ hasAccount: true, paused: null, totals: { pending: base.pending + a.itemsTotal } });
    const sent = await admin.mutation(api.payouts.send, { restaurantId: a.restaurantId });
    expect(sent.amount).toBe(base.pending + a.itemsTotal);
    await expect(admin.mutation(api.payouts.send, { restaurantId: a.restaurantId })).rejects.toThrow(/nothing_to_pay_out/);

    const s = await a.owner.query(api.payouts.mine, {});
    expect(s.totals).toMatchObject({ paidOut: base.paidOut + sent.amount, pending: 0, reconciles: true });
    const lines = (await a.owner.query(api.payouts.linesPage, { paginationOpts: { numItems: 50, cursor: null } })).page;
    expect(lines.filter((l) => l.status === "released").every((l) => l.payout === sent.reference)).toBe(true);
    const paid = (await admin.query(api.payouts.payoutsPage, { restaurantId: a.restaurantId, paginationOpts: { numItems: 10, cursor: null } })).page;
    expect(paid[0]).toMatchObject({ amount: sent.amount, account: { accountNumber: "••••4567" } });
    await expect(a.tourist.query(api.payouts.linesPage, { restaurantId: a.restaurantId, paginationOpts: { numItems: 5, cursor: null } })).rejects.toThrow(/forbidden/);

    // A refund after the payout is owed back and comes out of the next payout.
    const photo = await a.tourist.action(api.media.upload, { purpose: "restaurant_claim", mime: "image/jpeg", bytes: Uint8Array.of(255, 216, 255).buffer });
    const claimId = await a.tourist.mutation(api.restaurantClaims.file, { orderId: a.orderId, reason: "quality", details: "Cold when served.", amount: 3000, photos: [photo] });
    await a.owner.mutation(api.restaurantClaims.answer, { claimId, kind: "refund", note: "", photos: [] });
    expect((await a.owner.query(api.payouts.mine, {})).totals).toMatchObject({ pending: -3000, reconciles: true });
    const b = await serve(t, 3);
    const next = await admin.mutation(api.payouts.send, { restaurantId: a.restaurantId });
    expect(next.amount).toBe(b.itemsTotal - 3000);
    expect((await a.owner.query(api.payouts.mine, {})).totals).toMatchObject({ pending: 0, deductions: base.deductions + 3000, reconciles: true });

    const log = await t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).map((x) => x.action));
    expect(log.filter((x) => x === "payout.sent")).toHaveLength(2);
    expect(log).toContain("payout.set_account");
  });

  it("paused payouts are refused until resumed; only the admin pays out", async () => {
    const t = await seededBackend();
    const a = await serve(t, 1);
    await a.owner.mutation(api.payouts.setAccount, { account });
    const admin = await signInAs(t, "admin");
    await admin.mutation(api.payouts.setPaused, { restaurantId: a.restaurantId, paused: true, reason: "Open dispute on order R-1" });
    await expect(admin.mutation(api.payouts.send, { restaurantId: a.restaurantId })).rejects.toThrow(/payouts_paused/);
    expect((await a.owner.query(api.payouts.mine, {})).paused).toMatchObject({ reason: "Open dispute on order R-1" });
    await admin.mutation(api.payouts.setPaused, { restaurantId: a.restaurantId, paused: false });
    await admin.mutation(api.payouts.send, { restaurantId: a.restaurantId });

    await expect(a.owner.mutation(api.payouts.send, { restaurantId: a.restaurantId })).rejects.toThrow(/forbidden/);
    await expect(a.tourist.query(api.payouts.overview, {})).rejects.toThrow(/forbidden/);
    await expect(a.owner.mutation(api.payouts.setAccount, { account: { ...account, accountNumber: "12" } })).rejects.toThrow(/invalid_payout/);
  });
});

describe("payout account changes and running totals", () => {
  it("a changed payout account holds payouts for 48 hours and tells the staff and the owner", async () => {
    const t = await seededBackend();
    const a = await serve(t, 1);
    const admin = await signInAs(t, "admin");
    await a.owner.mutation(api.payouts.setAccount, { account });
    const startCount = (await a.owner.query(api.payouts.mine, {})).payoutCount;
    // The first account is used at once.
    const first = await admin.mutation(api.payouts.send, { restaurantId: a.restaurantId });

    const b = await serve(t, 2);
    const changed = { ...account, accountNumber: "09998887777" };
    await a.owner.mutation(api.payouts.setAccount, { account: changed });
    await expect(admin.mutation(api.payouts.send, { restaurantId: a.restaurantId })).rejects.toThrow(/payout_account_on_hold/);
    const row = (await admin.query(api.payouts.overview, {})).find((r) => r._id === a.restaurantId)!;
    expect(row.accountOnHoldUntil).toBeGreaterThan(Date.now());
    const notes = await t.run((ctx) => ctx.db.query("notifications").collect());
    const told = new Set(notes.filter((n) => n.title === "Payout account changed").map((n) => n.profileId));
    expect(told.size).toBeGreaterThanOrEqual(2);

    try {
      vi.useFakeTimers({ now: Date.now() + 49 * 60 * 60 * 1000, toFake: ["Date"] });
      const second = await admin.mutation(api.payouts.send, { restaurantId: a.restaurantId });
      expect(second.amount).toBe(b.itemsTotal);
      expect(second.reference).toMatch(new RegExp(`-${startCount + 2}$`));
      const s = await a.owner.query(api.payouts.mine, {});
      expect(s.payoutCount).toBe(startCount + 2);
      expect(s.totals).toMatchObject({ pending: 0, reconciles: true });
      expect(s.totals.paidOut).toBeGreaterThanOrEqual(first.amount + second.amount);
      // Saving the same account again is not a change and starts no new hold.
      await a.owner.mutation(api.payouts.setAccount, { account: changed });
      expect((await admin.query(api.payouts.overview, {})).find((r) => r._id === a.restaurantId)!.accountOnHoldUntil).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

