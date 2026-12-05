import { businessStatement, chargeEarned } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { requirePermission } from "./lib/auth";

/**
 * P2-15 restaurant payouts and statements (docs/roadmap/phase-2-expand-bolinao.md).
 *
 * The released share of each served (or no-show) order and event deposit is the restaurant's.
 * A payout sends everything released and not paid yet, minus the claim refunds it owes back
 * (businessDeductions). Demo gateway: payouts are recorded with a DEMO reference; the real
 * gateway sends them (Q18), and withholding tax is not applied until the tax adviser decides.
 * The schedule is decided with the restaurants; for now the admin sends payouts from Payouts.
 */

const MAX_ROWS = 2000;
const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ACCOUNT_LABEL = { gcash: "GCash", maya: "Maya", bank: "bank account" } as const;
const account = v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() });

async function ledger(ctx: QueryCtx, restaurantId: Id<"restaurants">) {
  const [charges, deductions, payouts] = await Promise.all([
    ctx.db.query("gatewayCharges").withIndex("by_businessId", (q) => q.eq("business.id", restaurantId)).order("desc").take(MAX_ROWS),
    ctx.db.query("businessDeductions").withIndex("by_businessId", (q) => q.eq("business.id", restaurantId)).order("desc").take(MAX_ROWS),
    ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", restaurantId)).order("desc").take(500),
  ]);
  const statement = businessStatement(
    charges.map((c) => ({ id: c._id, status: c.status, businessShare: c.businessShare, refunded: c.refunded, payoutId: c.payoutId ?? null })),
    deductions.map((d) => ({ chargeId: d.chargeId, amount: d.amount, status: d.status })),
    payouts,
  );
  return { charges, deductions, payouts, statement };
}

const masked = (a: Doc<"businessPayouts">["account"]) => ({ method: a.method, accountName: a.accountName, accountNumber: `••••${a.accountNumber.slice(-4)}` });

/** Per-order lines, payouts and totals: the restaurant's own statement and the admin's view of it. */
async function statementView(ctx: QueryCtx, r: Doc<"restaurants">) {
  const { deductions, payouts, statement } = await ledger(ctx, r._id);
  return {
    restaurant: { _id: r._id, name: r.name },
    totals: statement,
    payoutCount: payouts.length,
    account: r.payoutAccount ? masked(r.payoutAccount) : null,
    paused: r.payoutsPaused ? { reason: r.payoutsPaused.reason, at: r.payoutsPaused.at } : null,
    pendingDeductions: deductions.filter((d) => d.status === "pending").map((d) => ({ amount: d.amount, reason: d.reason, at: d._creationTime })),
  };
}

/** One statement line: what the charge was, what the restaurant earned on it, any refund owed, its payout. */
async function lineOf(ctx: QueryCtx, c: Doc<"gatewayCharges">) {
  let label = "Payment";
  if (c.subject.kind === "restaurantOrder") {
    const o = await ctx.db.get("restaurantOrders", c.subject.id);
    label = o ? `Order ${o.code} · ${o.date}${o.status === "no_show" ? " · no-show" : ""}` : "Order";
  } else if (c.subject.kind === "event") {
    const e = await ctx.db.get("restaurantEvents", c.subject.id);
    label = e ? `Event deposit · ${e.occasion} · ${e.date}` : "Event deposit";
  }
  const deducted = (await ctx.db.query("businessDeductions").withIndex("by_chargeId", (q) => q.eq("chargeId", c._id)).take(20)).reduce((s, d) => s + d.amount, 0);
  const payout = c.payoutId ? await ctx.db.get("businessPayouts", c.payoutId) : null;
  return {
    chargeId: c._id, at: c._creationTime, label, status: c.status, share: c.businessShare,
    earned: chargeEarned({ id: c._id, status: c.status, businessShare: c.businessShare, refunded: c.refunded }, deducted),
    deducted, payout: payout?.reference ?? null,
  };
}

/** The restaurant whose statement is read: the owner's own, or any (admin, with restaurantId). */
async function statementRestaurant(ctx: QueryCtx, restaurantId: Id<"restaurants"> | undefined) {
  if (restaurantId === undefined) return (await ownRestaurant(ctx)).r;
  const me = await requirePermission(ctx, "payout:manage");
  const r = await ctx.db.get("restaurants", restaurantId);
  if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "restaurant_not_found" });
  return r;
}

/** Orders and deposits of a statement, newest first (refunded-in-full charges left out). */
export const linesPage = query({
  args: { restaurantId: v.optional(v.id("restaurants")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { restaurantId, paginationOpts }) => {
    const r = await statementRestaurant(ctx, restaurantId);
    const result = await ctx.db.query("gatewayCharges").withIndex("by_businessId", (q) => q.eq("business.id", r._id))
      .filter((q) => q.neq(q.field("status"), "refunded"))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 50), maximumRowsRead: 500 });
    return { ...result, page: await Promise.all(result.page.map((c) => lineOf(ctx, c))) };
  },
});

/** Payouts sent to the restaurant, newest first. */
export const payoutsPage = query({
  args: { restaurantId: v.optional(v.id("restaurants")), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { restaurantId, paginationOpts }) => {
    const r = await statementRestaurant(ctx, restaurantId);
    const result = await ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", r._id))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25) });
    return {
      ...result,
      page: result.page.map((p) => ({ _id: p._id, at: p._creationTime, amount: p.amount, gross: p.gross, deductions: p.deductions, charges: p.charges, reference: p.reference, account: masked(p.account) })),
    };
  },
});

// ───────────────────────── restaurant ─────────────────────────

async function ownRestaurant(ctx: QueryCtx) {
  const me = await requirePermission(ctx, "restaurant:manage_listing");
  const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
  if (!r) throw new ConvexError({ code: "restaurant_not_found" });
  return { me, r };
}

/** The restaurant's statement: earned, refunds owed, held, paid out and pending, per order and per payout. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { r } = await ownRestaurant(ctx);
    return await statementView(ctx, r);
  },
});

/** Where payouts go. Only the owner sets it; Kadao sees it masked except when sending. */
export const setAccount = mutation({
  args: { account },
  returns: v.null(),
  handler: async (ctx, { account: a }) => {
    const { me, r } = await ownRestaurant(ctx);
    const accountName = a.accountName.trim();
    const accountNumber = a.accountNumber.replace(/\s/g, "");
    if (accountName.length < 2 || accountName.length > 80 || !/^[0-9+-]{4,40}$/.test(accountNumber)) throw new ConvexError({ code: "invalid_payout" });
    await ctx.db.patch("restaurants", r._id, { payoutAccount: { method: a.method, accountName, accountNumber } });
    await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "payout.set_account", entity: "restaurants", entityId: r._id, detail: `${a.method} ••••${accountNumber.slice(-4)}` });
    return null;
  },
});

// ───────────────────────── admin ─────────────────────────

/** Every restaurant with money on Kadao: totals, whether it can be paid, open disputes. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "payout:manage");
    const restaurants = await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).take(200);
    const rows = [];
    for (const r of restaurants) {
      const { statement, payouts } = await ledger(ctx, r._id);
      if (statement.earned === 0 && statement.held === 0 && payouts.length === 0) continue;
      const disputes = await ctx.db.query("restaurantClaims").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", r._id).eq("status", "escalated")).take(20);
      rows.push({
        _id: r._id, name: r.name, totals: statement, hasAccount: !!r.payoutAccount,
        paused: r.payoutsPaused ? { reason: r.payoutsPaused.reason } : null, openDisputes: disputes.length,
        lastPayout: payouts[0] ? { at: payouts[0]._creationTime, amount: payouts[0].amount, reference: payouts[0].reference } : null,
      });
    }
    return rows.sort((a, b) => b.totals.pending - a.totals.pending);
  },
});

export const statement = query({
  args: { restaurantId: v.id("restaurants") },
  handler: async (ctx, { restaurantId }) => {
    const me = await requirePermission(ctx, "payout:manage");
    const r = await ctx.db.get("restaurants", restaurantId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "restaurant_not_found" });
    return await statementView(ctx, r);
  },
});

/**
 * Pay out what is pending: every released share not paid before, minus the deductions owed.
 * Refused while payouts are paused, without a payout account, or when nothing is owed.
 */
export const send = mutation({
  args: { restaurantId: v.id("restaurants") },
  returns: v.object({ amount: v.number(), reference: v.string() }),
  handler: async (ctx, { restaurantId }) => {
    const me = await requirePermission(ctx, "payout:manage");
    const r = await ctx.db.get("restaurants", restaurantId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "restaurant_not_found" });
    if (r.payoutsPaused) throw new ConvexError({ code: "payouts_paused" });
    if (!r.payoutAccount) throw new ConvexError({ code: "no_payout_account" });
    const { charges, deductions } = await ledger(ctx, r._id);
    const dedByCharge = new Map<string, number>();
    for (const d of deductions) dedByCharge.set(d.chargeId, (dedByCharge.get(d.chargeId) ?? 0) + d.amount);
    const unpaid = charges.filter((c) => c.status === "released" && !c.payoutId);
    const owed = deductions.filter((d) => d.status === "pending");
    const gross = unpaid.reduce((s, c) => s + chargeEarned({ id: c._id, status: c.status, businessShare: c.businessShare, refunded: c.refunded }, dedByCharge.get(c._id) ?? 0), 0);
    const owedTotal = owed.reduce((s, d) => s + d.amount, 0);
    const amount = gross - owedTotal;
    if (amount <= 0) throw new ConvexError({ code: "nothing_to_pay_out", pending: amount });
    const count = (await ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", r._id)).take(1000)).length;
    const reference = `DEMO-PAYOUT-${r._id.slice(-5).toUpperCase()}-${count + 1}`;
    const payoutId = await ctx.db.insert("businessPayouts", {
      tenantId: r.tenantId, business: { kind: "restaurant", id: r._id }, amount, gross, deductions: owedTotal, charges: unpaid.length,
      account: r.payoutAccount, reference, sentBy: me._id,
    });
    for (const c of unpaid) await ctx.db.patch("gatewayCharges", c._id, { payoutId });
    for (const d of owed) await ctx.db.patch("businessDeductions", d._id, { status: "deducted", payoutId });
    await audit(ctx, {
      tenantId: r.tenantId, actorId: me._id, action: "payout.sent", entity: "businessPayouts", entityId: payoutId,
      detail: `${r.name}: ${peso(amount)} (${peso(gross)} earned − ${peso(owedTotal)} refunds) to ${ACCOUNT_LABEL[r.payoutAccount.method]} ••••${r.payoutAccount.accountNumber.slice(-4)}, ref ${reference}`,
    });
    if (r.ownerId) {
      await ctx.db.insert("notifications", {
        tenantId: r.tenantId, profileId: r.ownerId, type: "system", title: "Payout sent",
        body: `${peso(amount)} was sent to your ${ACCOUNT_LABEL[r.payoutAccount.method]} (${peso(gross)} earned${owedTotal ? ` − ${peso(owedTotal)} refunds` : ""}). Reference ${reference}.`,
        bookingId: null, read: false,
      });
    }
    return { amount, reference };
  },
});

/** Pause or resume a restaurant's payouts (for example during an open dispute). */
export const setPaused = mutation({
  args: { restaurantId: v.id("restaurants"), paused: v.boolean(), reason: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "payout:manage");
    const r = await ctx.db.get("restaurants", args.restaurantId);
    if (!r || r.tenantId !== me.tenantId) throw new ConvexError({ code: "restaurant_not_found" });
    if (args.paused) {
      const reason = (args.reason ?? "").trim();
      if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
      await ctx.db.patch("restaurants", r._id, { payoutsPaused: { reason, at: Date.now(), by: me._id } });
      await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "payout.paused", entity: "restaurants", entityId: r._id, detail: reason });
    } else {
      await ctx.db.patch("restaurants", r._id, { payoutsPaused: undefined });
      await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "payout.resumed", entity: "restaurants", entityId: r._id });
    }
    return null;
  },
});
