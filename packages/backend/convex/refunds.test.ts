import { expect, it, vi } from "vitest";

import { seededBackend, signInAs, type TestBackend } from "../test/helpers";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { appendCredit } from "./lib/ledger";

const gcash = { method: "gcash" as const, accountName: "Marc Dela Cruz", accountNumber: "09171234567" };

/** Give the demo tourist in-app credit the way a cancellation does (append-only ledger row). */
async function giveCredit(t: TestBackend, amount: number) {
  return await t.run(async (ctx) => {
    const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    await appendCredit(ctx, { tenantId: tourist.tenantId, profileId: tourist._id, kind: "credit_cancellation", amount, ref: "test-cancel" });
    return tourist._id;
  });
}

const ledgerKinds = (t: TestBackend, profileId: Id<"profiles">) =>
  t.run(async (ctx) => (await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).collect()).map((e) => [e.kind, e.amount, e.balanceAfter]));

it("TC-P1-15-02 a cash-out recorded with its transfer reference debits the credit and is audited", async () => {
  const t = await seededBackend();
  const touristId = await giveCredit(t, 3000);
  const admin = await signInAs(t, "admin");
  const tourist = await signInAs(t, "tourist");

  await expect(admin.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 3500, payout: gcash, paymentRef: "GC-1" })).rejects.toThrow(/credit_insufficient/);
  await expect(admin.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 10.5, payout: gcash, paymentRef: "GC-1" })).rejects.toThrow(/invalid_amount/);
  await expect(admin.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 1000, payout: gcash, paymentRef: " " })).rejects.toThrow(/invalid_reference/);
  await expect(admin.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 1000, payout: { ...gcash, accountNumber: "1" }, paymentRef: "GC-1" })).rejects.toThrow(/invalid_payout/);

  await admin.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 2000, payout: gcash, paymentRef: "GC-778899", note: "Called the guest" });
  expect(await ledgerKinds(t, touristId)).toEqual([["credit_cancellation", 3000, 3000], ["debit_cash_refund", 2000, 1000]]);
  expect((await tourist.query(api.refunds.mine, {})).balance).toBe(1000);

  const log = await admin.query(api.activity.page, { paginationOpts: { numItems: 5, cursor: null }, entity: "refundRequests" });
  expect(log.page[0]).toMatchObject({ action: "refund.sent", label: "Cash-out sent", actor: { name: "Demo Admin" } });
  expect(log.page[0]!.detail).toContain("GC-778899");
  expect(log.page[0]!.detail).not.toContain("09171234567");

  const sent = await admin.query(api.refunds.requests, { paginationOpts: { numItems: 10, cursor: null }, status: "sent" });
  expect(sent.page[0]).toMatchObject({ amount: 2000, source: "staff", paymentRef: "GC-778899", decidedBy: "Demo Admin", name: "Marc" });
  const inbox = await t.run(async (ctx) => (await ctx.db.query("notifications").withIndex("by_profileId", (q) => q.eq("profileId", touristId)).collect()).map((n) => n.title));
  expect(inbox).toContain("Cash-out sent");
});

it("lets a customer ask once at a time, flags the 3rd request in 30 days, and keeps credit on decline", async () => {
  const t = await seededBackend();
  await giveCredit(t, 5000);
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const ask = () => tourist.mutation(api.refunds.request, { amount: 1000, reason: "Trip cancelled, need cash", payout: gcash });

  await expect(tourist.mutation(api.refunds.request, { amount: 9000, reason: "Too much", payout: gcash })).rejects.toThrow(/credit_insufficient/);
  const first = await ask();
  await expect(ask()).rejects.toThrow(/refund_already_open/);
  expect((await admin.query(api.refunds.overview, {})).openRequests).toBe(1);

  await expect(admin.mutation(api.refunds.reject, { requestId: first, reason: "" })).rejects.toThrow(/invalid_reason/);
  await admin.mutation(api.refunds.reject, { requestId: first, reason: "Account name does not match." });
  expect((await tourist.query(api.refunds.mine, {})).balance).toBe(5000);
  await expect(admin.mutation(api.refunds.send, { requestId: first, paymentRef: "GC-1" })).rejects.toThrow(/refund_not_open/);

  const second = await ask();
  await admin.mutation(api.refunds.send, { requestId: second, paymentRef: "GC-2" });
  const third = await ask();
  const open = await admin.query(api.refunds.requests, { paginationOpts: { numItems: 10, cursor: null }, status: "requested" });
  expect(open.page.find((r) => r._id === third)).toMatchObject({ flagged: true, source: "customer" });
  expect((await admin.query(api.refunds.overview, {})).flagged).toBe(1);

  // A staff cash-out while the customer has an open request is refused: answer the request instead.
  const touristId = open.page[0]!.profileId;
  await expect(admin.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 500, payout: gcash, paymentRef: "GC-3" })).rejects.toThrow(/refund_already_open/);
});

it("is for refund staff only; customers see only their own requests", async () => {
  const t = await seededBackend();
  const touristId = await giveCredit(t, 1000);
  for (const who of ["lgu", "dispatcher", "tourist", "driver01"]) {
    const as = await signInAs(t, who);
    await expect(as.query(api.refunds.balances, {})).rejects.toThrow(/forbidden/);
    await expect(as.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 100, payout: gcash, paymentRef: "X-123" })).rejects.toThrow(/forbidden/);
  }
  const driver = await signInAs(t, "driver01");
  await expect(driver.mutation(api.refunds.request, { amount: 100, reason: "Want cash", payout: gcash })).rejects.toThrow(/forbidden/);
  const superAdmin = await signInAs(t, "superadmin");
  await expect(superAdmin.query(api.refunds.balances, {})).resolves.toBeTruthy();
});

it("lists credit balances with contact details and paid bookings that were cancelled", async () => {
  const t = await seededBackend();
  await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const terminal = (await ctx.db.query("terminals").first())!;
    const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    await ctx.db.patch("profiles", tourist._id, { phone: "+63 917 555 0101" });
    const quote = { fare: 5000, bookingFee: 1000, deposit: 0, total: 6000, driverShare: 5500, platformShare: 500, fareTableVersion: 1, settingsVersion: 1 };
    const base = { tenantId: tenant._id, terminalId: terminal._id, touristId: tourist._id, driverId: null, kind: "ride" as const, status: "cancelled" as const, pickup: "Terminal", destinationSlug: "patar", tourId: null, quote };
    const paid = await ctx.db.insert("bookings", { ...base, tripCode: "R-1" });
    await ctx.db.insert("payments", { tenantId: tenant._id, bookingId: paid, profileId: tourist._id, method: "gcash", amount: 600, creditApplied: 400, reference: "R-1", status: "paid" });
    await appendCredit(ctx, { tenantId: tenant._id, profileId: tourist._id, kind: "credit_cancellation", amount: 1000, ref: paid });
    const resortPaid = await ctx.db.insert("bookings", { ...base, tripCode: "R-2" });
    await ctx.db.insert("payments", { tenantId: tenant._id, bookingId: resortPaid, profileId: tourist._id, method: "resort", amount: 1000, creditApplied: 0, reference: "R-2", status: "paid" });
    await ctx.db.insert("bookings", { ...base, tripCode: "R-3" }); // never paid
  });
  const admin = await signInAs(t, "admin");

  const balances = await admin.query(api.refunds.balances, {});
  expect(balances.rows).toEqual([expect.objectContaining({ name: "Marc", phone: "+63 917 555 0101", balance: 1000, openRequestId: null })]);
  expect(balances.total).toBe(1000);
  expect((await admin.query(api.refunds.balances, { search: "nobody" })).rows).toHaveLength(0);

  const cancelled = await admin.query(api.refunds.cancellations, { paginationOpts: { numItems: 20, cursor: null } });
  expect(cancelled.page.map((r) => [r.method, r.credited])).toEqual([["resort", 0], ["gcash", 1000]]);
});

it("a pending cash-out holds its amount: checkout cannot spend it, so staff can still record the transfer", async () => {
  const t = await seededBackend();
  await giveCredit(t, 1500);
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const requestId = await tourist.mutation(api.refunds.request, { amount: 1000, reason: "Going home early", payout: gcash });

  // Only the ₱5 not asked for in cash can pay a booking fee.
  expect(await tourist.query(api.bookings.creditBalance, {})).toBe(500);
  const bookingId = await tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });
  await expect(tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash", creditOnly: true })).rejects.toThrow(/credit_insufficient/);
  expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" })).toMatchObject({ creditApplied: 500, charged: 500 });

  // The staff member sent the money by hand: recording it still works.
  expect(await tourist.query(api.receipts.get, { kind: "cashout", transactionId: requestId })).toBeNull();
  await admin.mutation(api.refunds.send, { requestId, paymentRef: "GC-445566" });
  expect(await tourist.query(api.receipts.get, { kind: "cashout", transactionId: requestId })).toMatchObject({
    title: "Cash-out receipt", amount: 1000, reference: "GC-445566",
  });
  expect(await admin.query(api.receipts.get, { kind: "cashout", transactionId: requestId })).toBeNull();
  expect(await tourist.query(api.receipts.get, { kind: "booking", transactionId: bookingId })).toMatchObject({
    title: "Ride receipt", amount: 1000,
    lines: expect.arrayContaining([{ label: "GCash", value: 500 }, { label: "Kadao credits", value: 500 }]),
  });
  expect((await tourist.query(api.refunds.mine, {})).balance).toBe(0);
});

it("an open cash-out request older than 30 days still blocks a second one", async () => {
  const t = await seededBackend();
  await giveCredit(t, 5000);
  const tourist = await signInAs(t, "tourist");
  await tourist.mutation(api.refunds.request, { amount: 1000, reason: "Trip cancelled, need cash", payout: gcash });
  try {
    vi.useFakeTimers({ now: Date.now() + 40 * 24 * 60 * 60 * 1000, toFake: ["Date"] });
    await expect(tourist.mutation(api.refunds.request, { amount: 1000, reason: "Asking again", payout: gcash })).rejects.toThrow(/refund_already_open/);
  } finally {
    vi.useRealTimers();
  }
});

it("the balances list reads each account's kept balance; a backfill fills older accounts", async () => {
  const t = await seededBackend();
  const admin = await signInAs(t, "admin");
  const touristId = await t.run(async (ctx) => {
    const tourist = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    // Credit from before the kept balance existed: only the ledger knows it.
    await ctx.db.insert("ledgerEntries", { tenantId: tourist.tenantId, profileId: tourist._id, kind: "credit_promo", amount: 2500, ref: "old", balanceAfter: 2500 });
    return tourist._id;
  });
  expect((await admin.query(api.refunds.balances, {})).rows.find((r) => r.profileId === touristId)).toBeUndefined();
  await t.mutation(internal.refunds.backfillCreditBalances, {});
  await t.finishAllScheduledFunctions(() => {});
  expect((await admin.query(api.refunds.balances, {})).rows.find((r) => r.profileId === touristId)).toMatchObject({ balance: 2500 });
});


// ───────────── promo credit pays bookings only (decided 2026-12-10) ─────────────

const givePromo = async (t: TestBackend, amount: number) =>
  (await signInAs(t, "admin")).mutation(api.refunds.issuePromoCredit, { account: "tourist", amount, reason: "Sorry for the late driver" });
const bookRide = (tourist: Awaited<ReturnType<typeof signInAs>>) =>
  tourist.mutation(internal.bookings.createRide, { destinationSlug: "patar", pickup: "Terminal", pickupAt: null });

it("promo credit cannot be cashed out, by the customer or by staff; other credit can", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  await givePromo(t, 5000);
  const ask = (amount: number) => tourist.mutation(api.refunds.request, { amount, reason: "Need cash", payout: gcash });
  await expect(ask(100)).rejects.toThrow(/promo_not_cashable/);

  const touristId = await giveCredit(t, 2000);
  expect(await tourist.query(api.refunds.mine, {})).toMatchObject({ balance: 7000, promo: 5000, cashable: 2000 });
  expect((await admin.query(api.refunds.balances, {})).rows[0]).toMatchObject({ balance: 7000, cashable: 2000 });
  await expect(ask(2001)).rejects.toThrow(/promo_not_cashable/);
  await expect(ask(7001)).rejects.toThrow(/credit_insufficient/);
  await expect(admin.mutation(api.refunds.recordCashout, { profileId: touristId, amount: 2001, payout: gcash, paymentRef: "GC-1" })).rejects.toThrow(/promo_not_cashable/);

  // Paying a booking while the cash-out waits uses the promo credit; the cash is still there to send.
  const requestId = await ask(2000);
  expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId: await bookRide(tourist), method: "gcash" })).toMatchObject({ creditApplied: 1000 });
  await admin.mutation(api.refunds.send, { requestId, paymentRef: "GC-2" });
  expect(await tourist.query(api.refunds.mine, {})).toMatchObject({ balance: 4000, promo: 4000, cashable: 0 });
});

it("cancelling a booking paid with promo credit gives promo credit back, not cash", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  await givePromo(t, 400);
  await giveCredit(t, 300);
  // ₱10: ₱4 promo, ₱3 other credit, ₱3 by GCash.
  const bookingId = await bookRide(tourist);
  expect(await tourist.mutation(api.bookings.payBookingFee, { bookingId, method: "gcash" })).toMatchObject({ creditApplied: 700, charged: 300 });
  expect(await tourist.query(api.refunds.mine, {})).toMatchObject({ balance: 0, promo: 0, cashable: 0 });
  await tourist.mutation(api.bookings.cancel, { bookingId, refundTo: "credit" });
  expect(await tourist.query(api.refunds.mine, {})).toMatchObject({ balance: 1000, promo: 400, cashable: 600 });
});

it("credit from before promo was tracked follows the same rule, and a cash-out already asked for is honoured", async () => {
  const t = await seededBackend();
  const tourist = await signInAs(t, "tourist");
  const admin = await signInAs(t, "admin");
  const bookingId = await bookRide(tourist);
  const requestId = await t.run(async (ctx) => {
    const p = (await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", "tourist")).unique())!;
    const old = { tenantId: p.tenantId, profileId: p._id };
    await ctx.db.insert("ledgerEntries", { ...old, kind: "credit_promo", amount: 5000, ref: "promo:x", balanceAfter: 5000 });
    await ctx.db.insert("ledgerEntries", { ...old, kind: "debit_checkout", amount: 1000, ref: bookingId, balanceAfter: 4000 });
    return await ctx.db.insert("refundRequests", { ...old, amount: 1500, reason: "Asked before the rule", payout: gcash, status: "requested", source: "customer", flagged: false });
  });
  expect(await tourist.query(api.refunds.mine, {})).toMatchObject({ balance: 4000, promo: 4000, cashable: 0 });
  await admin.mutation(api.refunds.send, { requestId, paymentRef: "GC-3" });
  expect(await tourist.query(api.refunds.mine, {})).toMatchObject({ balance: 2500, promo: 2500, cashable: 0 });
  // The old booking is cancelled now: its promo credit comes back as promo credit.
  await t.run(async (ctx) => {
    const b = (await ctx.db.get("bookings", bookingId))!;
    await appendCredit(ctx, { tenantId: b.tenantId, profileId: b.touristId, kind: "credit_cancellation", amount: 1000, ref: bookingId });
  });
  expect(await tourist.query(api.refunds.mine, {})).toMatchObject({ balance: 3500, promo: 3500, cashable: 0 });
});
