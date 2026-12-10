import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission, requireProfile } from "./lib/auth";
import { appendCredit, availableCredit, creditParts } from "./lib/ledger";
import { idempotentMutation } from "./lib/idempotency";
import { configToday } from "./lib/tenant";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";

/**
 * P1-15: refunds and cash-outs of in-app credit (docs/architecture/payments.md).
 *
 * A cancelled paid booking already returns its fee as credit (bookings.cancel). A customer can then
 * ask for that credit in cash. For the MVP staff send the money by hand to the customer's own
 * GCash, Maya or bank account and record the transfer reference here; that writes a
 * `debit_cash_refund` ledger entry and an audit entry. Credit is never edited directly.
 * Promo credit pays bookings only and cannot be cashed out (decided 2026-12-10, lib/ledger.ts).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
// Requests in 30 days before the next one is flagged for review: tenant setting refunds.cashOutsBeforeFlag.
const MAX_LIST = 500;

const payout = v.object({
  method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")),
  accountName: v.string(),
  accountNumber: v.string(),
});
type Payout = { method: "gcash" | "maya" | "bank"; accountName: string; accountNumber: string };

function cleanPayout(p: Payout): Payout {
  const accountName = p.accountName.trim();
  const accountNumber = p.accountNumber.trim();
  if (accountName.length < 2 || accountName.length > 80 || accountNumber.length < 4 || accountNumber.length > 40) {
    throw new ConvexError({ code: "invalid_payout" });
  }
  return { method: p.method, accountName, accountNumber };
}

function cleanText(text: string, code: string, max: number, min = 1) {
  const t = text.trim();
  if (t.length < min || t.length > max) throw new ConvexError({ code });
  return t;
}

function assertAmount(amount: number, balance: number) {
  if (!Number.isInteger(amount) || amount <= 0) throw new ConvexError({ code: "invalid_amount" });
  if (amount > balance) throw new ConvexError({ code: "credit_insufficient", balance });
}

/** A cash-out is within the credit that can be cashed out: not the promo credit. */
async function assertCashable(ctx: QueryCtx, profileId: Id<"profiles">, amount: number) {
  const { balance, cashable } = await creditParts(ctx, profileId);
  if (Number.isInteger(amount) && amount > cashable && amount <= balance) throw new ConvexError({ code: "promo_not_cashable", cashable });
  assertAmount(amount, cashable);
}

async function recentRequests(ctx: QueryCtx, profileId: Id<"profiles">, now: number) {
  const rows = await ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", profileId)).order("desc").take(20);
  return rows.filter((r) => r._creationTime >= now - 30 * DAY_MS);
}

/** How staff can reach a customer: phone if given, and the email they signed up with. */
const contact = (p: Doc<"profiles"> | null) => ({
  name: p?.name ?? "Deleted account",
  phone: p?.phone ?? null,
  email: p && p.username.includes("@") ? p.username : null,
});

async function notifyCustomer(ctx: MutationCtx, r: Doc<"refundRequests">, title: string, body: string) {
  await addNotification(ctx, { tenantId: r.tenantId, profileId: r.profileId, type: "system", title, body, bookingId: null, read: false });
}

const peso = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Write the cash-out to the ledger and mark the request sent. The transfer was made by hand. */
async function markSent(ctx: MutationCtx, staff: Doc<"profiles">, r: Doc<"refundRequests">, paymentRef: string) {
  // What can be cashed out was checked when it was asked for, and is held since then.
  const balance = await availableCredit(ctx, r.profileId);
  assertAmount(r.amount, balance);
  await appendCredit(ctx, { tenantId: r.tenantId, profileId: r.profileId, kind: "debit_cash_refund", amount: r.amount, ref: r._id }, balance);
  await ctx.db.patch("refundRequests", r._id, { status: "sent", decidedBy: staff._id, decidedAt: Date.now(), paymentRef });
  await audit(ctx, {
    tenantId: r.tenantId, actorId: staff._id, action: "refund.sent", entity: "refundRequests", entityId: r._id,
    detail: `${peso(r.amount)} to ${r.payout.method} ••••${r.payout.accountNumber.slice(-4)}, ref ${paymentRef}`,
  });
  await notifyCustomer(ctx, r, "Cash-out sent", `We sent ${peso(r.amount)} to your ${r.payout.method === "bank" ? "bank account" : r.payout.method === "gcash" ? "GCash" : "Maya"} account. Reference: ${paymentRef}.`);
}

// ───────────────────────── customer ─────────────────────────

/** A customer asks for (part of) their credit in cash. One open request at a time. */
export const request = idempotentMutation("refunds.request", {
  args: { amount: v.number(), reason: v.string(), payout },
  handler: async (ctx, args) => {
    const me = await requireProfile(ctx);
    if (me.activeRole !== "tourist") throw new ConvexError({ code: "forbidden" });
    await assertCashable(ctx, me._id, args.amount);
    const reason = cleanText(args.reason, "invalid_reason", 500, 3);
    // Any open request, however old: a request outside the recent window must still block a second one.
    const open = await ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).filter((q) => q.eq(q.field("status"), "requested")).first();
    if (open) throw new ConvexError({ code: "refund_already_open" });
    const recent = await recentRequests(ctx, me._id, Date.now());
    const id = await ctx.db.insert("refundRequests", {
      tenantId: me.tenantId, profileId: me._id, amount: args.amount, reason, payout: cleanPayout(args.payout),
      status: "requested", source: "customer", flagged: recent.length >= (await configToday(ctx, me.tenantId)).refunds.cashOutsBeforeFlag,
    });
    await notifyActiveRoles(ctx, me.tenantId, ["admin", "super_admin", "accountant"], "Cash-out to send", `${me.name} asked for ${peso(args.amount)} of their credit in cash. See Refunds.`);
    return id;
  },
});

const LEDGER_LABEL = {
  credit_cancellation: "Refund to credit (cancelled booking)",
  credit_promo: "Promo credit",
  debit_checkout: "Used to pay a booking fee",
  debit_cash_refund: "Cashed out",
} as const;

/** The customer's wallet: credit balance, credit history and cash-out requests. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireProfile(ctx);
    const rows = await ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(20);
    const ledger = await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc").take(30);
    return {
      /** `promo` pays bookings only; `cashable` is the rest. */
      ...(await creditParts(ctx, me._id)),
      history: ledger.map((e) => ({
        _id: e._id, at: e._creationTime, label: LEDGER_LABEL[e.kind],
        amount: e.kind.startsWith("debit") ? -e.amount : e.amount, balanceAfter: e.balanceAfter ?? null,
      })),
      requests: rows.map((r) => ({ _id: r._id, at: r._creationTime, amount: r.amount, status: r.status, paymentRef: r.paymentRef ?? null, note: r.note ?? null, method: r.payout.method })),
    };
  },
});

/** The customer's credit history, newest first (the wallet page loads more as it scrolls). */
export const historyPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const me = await requireProfile(ctx);
    const result = await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).order("desc")
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 50) });
    return {
      ...result,
      page: result.page.map((e) => ({
        _id: e._id, at: e._creationTime, label: LEDGER_LABEL[e.kind],
        amount: e.kind.startsWith("debit") ? -e.amount : e.amount, balanceAfter: e.balanceAfter ?? null,
      })),
    };
  },
});

// ───────────────────────── staff ─────────────────────────

/** Headline numbers for the refunds page. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "refund:process");
    const open = await ctx.db.query("refundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "requested")).take(MAX_LIST + 1);
    const toSendBack = await ctx.db.query("refundTransfers").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "waiting")).take(MAX_LIST);
    return {
      /** QR payments to send back to the customer's wallet (refundTransfers.ts). */
      toSendBack: toSendBack.length, toSendBackAmount: toSendBack.reduce((sum, r) => sum + r.amount, 0),
      openRequests: Math.min(open.length, MAX_LIST),
      openAmount: open.slice(0, MAX_LIST).reduce((sum, r) => sum + r.amount, 0),
      flagged: open.filter((r) => r.flagged).length,
    };
  },
});

/** Everyone holding credit, largest balance first, with how to contact them (reads profiles by balance, not the ledger). */
export const balances = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "refund:process");
    const holders = await ctx.db.query("profiles").withIndex("by_tenantId_and_creditBalance", (q) => q.eq("tenantId", me.tenantId).gt("creditBalance", 0))
      .order("desc").take(MAX_LIST + 1);
    const needle = args.search?.trim().toLowerCase();
    const rows = [];
    for (const p of holders.slice(0, MAX_LIST)) {
      const c = contact(p);
      if (needle && ![c.name, c.phone ?? "", c.email ?? "", p.username].some((x) => x.toLowerCase().includes(needle))) continue;
      const open = await ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).filter((q) => q.eq(q.field("status"), "requested")).first();
      rows.push({ profileId: p._id, ...c, balance: p.creditBalance ?? 0, cashable: (await creditParts(ctx, p._id)).cashable, lastActivity: p.creditUpdatedAt ?? p._creationTime, openRequestId: open?._id ?? null });
    }
    return { rows, total: rows.reduce((sum, r) => sum + r.balance, 0), limited: holders.length > MAX_LIST };
  },
});

/**
 * One-time backfill of profiles.creditBalance for accounts whose credit predates it. Run from the
 * Convex dashboard or CLI (`npx convex run refunds:backfillCreditBalances`); it continues on its own.
 */
export const backfillCreditBalances = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("profiles").paginate({ numItems: 200, cursor: cursor ?? null });
    for (const p of page.page) {
      if (p.creditBalance !== undefined) continue;
      const latest = await ctx.db.query("ledgerEntries").withIndex("by_profileId", (q) => q.eq("profileId", p._id)).order("desc").first();
      if (!latest) continue;
      const balance = await availableCredit(ctx, p._id);
      await ctx.db.patch("profiles", p._id, { creditBalance: balance, creditUpdatedAt: latest._creationTime });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.refunds.backfillCreditBalances, { cursor: page.continueCursor });
    return null;
  },
});

/** Paid bookings that were cancelled: their fee went back to the customer's method and/or credit. */
export const cancellations = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "refund:process");
    const result = await ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", "cancelled")).order("desc").paginate(args.paginationOpts);
    const page = [];
    for (const b of result.page) {
      const payment = await ctx.db.query("payments").withIndex("by_bookingId", (q) => q.eq("bookingId", b._id)).filter((q) => q.eq(q.field("status"), "paid")).first();
      if (!payment) continue; // never paid: nothing to refund
      const p = await ctx.db.get("profiles", b.touristId);
      const tour = b.tourId ? await ctx.db.get("tours", b.tourId) : null;
      page.push({
        bookingId: b._id, at: payment.refund?.at ?? b._creationTime, kind: b.kind, item: tour?.name ?? b.dropoffName ?? b.destinationSlug ?? "—",
        profileId: b.touristId, ...contact(p),
        method: payment.method,
        // A fee the resort paid for its guest is not the customer's money: it is not refunded.
        // Before 2026-12-06 every refund went to credit (no `refund` record on the payment).
        credited: payment.method === "resort" ? 0 : payment.refund ? payment.refund.toCredit : payment.amount + payment.creditApplied,
        toMethod: payment.refund?.toMethod ?? 0,
        ...(await creditParts(ctx, b.touristId)),
      });
    }
    return { ...result, page };
  },
});

const requestRow = async (ctx: QueryCtx, r: Doc<"refundRequests">) => {
  const p = await ctx.db.get("profiles", r.profileId);
  const staff = r.decidedBy ? await ctx.db.get("profiles", r.decidedBy) : null;
  return {
    _id: r._id, at: r._creationTime, profileId: r.profileId, ...contact(p), amount: r.amount, reason: r.reason, payout: r.payout,
    status: r.status, source: r.source, flagged: r.flagged, paymentRef: r.paymentRef ?? null, note: r.note ?? null,
    decidedAt: r.decidedAt ?? null, decidedBy: staff?.name ?? null, balance: await availableCredit(ctx, r.profileId),
  };
};

/** Cash-out requests by status, newest first. */
export const requests = query({
  args: { paginationOpts: paginationOptsValidator, status: v.union(v.literal("requested"), v.literal("sent"), v.literal("rejected")) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "refund:process");
    const result = await ctx.db.query("refundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", args.status)).order("desc").paginate(args.paginationOpts);
    const page = [];
    for (const r of result.page) page.push(await requestRow(ctx, r));
    return { ...result, page };
  },
});

/** Up to 5,000 sent and rejected cash-outs for a CSV download. */
export const exportHistory = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "refund:process");
    const rows = [];
    for (const status of ["sent", "rejected", "requested"] as const) {
      const docs = await ctx.db.query("refundRequests").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId).eq("status", status)).order("desc").take(5000);
      for (const r of docs) rows.push(await requestRow(ctx, r));
    }
    return rows.sort((a, b) => b.at - a.at);
  },
});

/** Mark a customer's request as paid: the money was transferred by hand with this reference. */
export const send = idempotentMutation("refunds.send", {
  permission: "refund:process",
  args: { requestId: v.id("refundRequests"), paymentRef: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "refund:process");
    const r = await ctx.db.get("refundRequests", args.requestId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "request_not_found" });
    if (r.status !== "requested") throw new ConvexError({ code: "refund_not_open" });
    if (r.profileId === me._id) throw new ConvexError({ code: "own_cashout" });
    await markSent(ctx, me, r, cleanText(args.paymentRef, "invalid_reference", 80, 3));
    return null;
  },
});

/** Decline a request; the credit stays with the customer and they are told why. */
export const reject = mutation({
  args: { requestId: v.id("refundRequests"), reason: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "refund:process");
    const r = await ctx.db.get("refundRequests", args.requestId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "request_not_found" });
    if (r.status !== "requested") throw new ConvexError({ code: "refund_not_open" });
    const note = cleanText(args.reason, "invalid_reason", 500, 3);
    await ctx.db.patch("refundRequests", r._id, { status: "rejected", decidedBy: me._id, decidedAt: Date.now(), note });
    await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "refund.rejected", entity: "refundRequests", entityId: r._id, detail: note });
    await notifyCustomer(ctx, r, "Cash-out not sent", `Your cash-out request for ${peso(r.amount)} was declined: ${note} Your credit is still in your account.`);
    return null;
  },
});

/**
 * Record a cash-out arranged with the customer by phone, SMS or email, after the money was sent by
 * hand. Same rules as a customer request: amount within the balance, transfer reference required.
 */
export const recordCashout = idempotentMutation("refunds.recordCashout", {
  permission: "refund:process",
  args: { profileId: v.id("profiles"), amount: v.number(), payout, paymentRef: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "refund:process");
    const customer = await ctx.db.get("profiles", args.profileId);
    if (!customer || customer.tenantId !== me.tenantId) throw new ConvexError({ code: "profile_missing" });
    if (customer._id === me._id) throw new ConvexError({ code: "own_cashout" });
    await assertCashable(ctx, customer._id, args.amount);
    const paymentRef = cleanText(args.paymentRef, "invalid_reference", 80, 3);
    const note = args.note?.trim() ? cleanText(args.note, "invalid_reason", 500) : "Arranged with the customer by staff";
    // A customer who already asked: this cash-out answers that request instead of adding another.
    const open = await ctx.db.query("refundRequests").withIndex("by_profileId", (q) => q.eq("profileId", customer._id)).filter((q) => q.eq(q.field("status"), "requested")).first();
    if (open) throw new ConvexError({ code: "refund_already_open" });
    const recent = await recentRequests(ctx, customer._id, Date.now());
    const requestId = await ctx.db.insert("refundRequests", {
      tenantId: me.tenantId, profileId: customer._id, amount: args.amount, reason: note, payout: cleanPayout(args.payout),
      status: "requested", source: "staff", flagged: recent.length >= (await configToday(ctx, me.tenantId)).refunds.cashOutsBeforeFlag,
    });
    await markSent(ctx, me, (await ctx.db.get("refundRequests", requestId))!, paymentRef);
    return requestId;
  },
});

/** At most ₱1,000 of promo credit at a time. */
const PROMO_MAX = 100_000;

/**
 * Promo credit (for example a goodwill gesture after a bad trip). It pays bookings and cannot be cashed
 * out; a cancelled booking gives it back as promo credit. Capped and audited; the customer is told.
 */
export const issuePromoCredit = idempotentMutation("refunds.issuePromoCredit", {
  permission: "credit:issue_promo",
  args: { account: v.string(), amount: v.number(), reason: v.string() },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "credit:issue_promo");
    const handle = args.account.trim().toLowerCase();
    const customer = handle ? await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", handle)).unique() : null;
    if (!customer || customer.tenantId !== me.tenantId || customer.suspended || !customer.roles.includes("tourist")) throw new ConvexError({ code: "profile_missing" });
    if (customer._id === me._id) throw new ConvexError({ code: "own_cashout" });
    if (!Number.isInteger(args.amount) || args.amount < 100 || args.amount > PROMO_MAX) throw new ConvexError({ code: "invalid_amount" });
    const reason = cleanText(args.reason, "invalid_reason", 300, 3);
    await appendCredit(ctx, { tenantId: me.tenantId, profileId: customer._id, kind: "credit_promo", amount: args.amount, ref: `promo:${me._id}` });
    await audit(ctx, { tenantId: me.tenantId, actorId: me._id, action: "credit.promo", entity: "profiles", entityId: customer._id, detail: `${peso(args.amount)}: ${reason}` });
    await addNotification(ctx, {
      tenantId: me.tenantId, profileId: customer._id, type: "system", title: "Kadao credit added",
      body: `${peso(args.amount)} was added to your Kadao credit: ${reason}. Use it on your next booking; it cannot be cashed out.`, bookingId: null, read: false,
    });
    return null;
  },
});

