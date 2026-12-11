import { NO_PAYOUTS, addPayout, chargeEarned, formatPesoExact, runningStatement, type PaidTotals } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./lib/audit";
import { notifyActiveRoles } from "./lib/notify";
import { requirePermission, requireProfile } from "./lib/auth";
import { ownResort } from "./lib/stays";
import { ACCOUNT_CHANGE_HOLD_MS, ACCOUNT_LABEL, BUSINESS_TABLE, asBusiness, changePayoutAccount, loadBusiness, patchBusiness, refOf, type Business, type BusinessDoc, type BusinessRef } from "./lib/payoutAccount";
import { addNotification } from "./lib/notifications";

/**
 * P2-15 business payouts and statements (docs/roadmap/phase-2-expand-bolinao.md): restaurants
 * and, since 2026-12-07, resorts (their released stay deposits), through the same ledger.
 *
 * The released share of each served (or no-show) order, event deposit or completed stay is the business's.
 * A payout sends everything released and not paid yet, minus the claim refunds it owes back
 * (businessDeductions). Staff send the money from Kadao's wallet or bank and record the transfer
 * reference; a gateway will send it later (Q18). Withholding tax is not applied until the tax adviser decides.
 * The schedule is decided with the restaurants; for now the admin sends payouts from Payouts.
 */

/** Rows read per bucket: charges and deductions since the last payout, and shares still held. */
const MAX_OPEN_ROWS = 1000;
export const businessRef = v.union(
  v.object({ kind: v.literal("restaurant"), id: v.id("restaurants") }),
  v.object({ kind: v.literal("resort"), id: v.id("resorts") }),
  v.object({ kind: v.literal("guide"), id: v.id("guides") }),
);
const NOT_FOUND = { restaurant: "restaurant_not_found", resort: "unknown_resort", guide: "guide_not_found" } as const;

/** A business of the caller's tenant, for staff. */
async function businessFor(ctx: QueryCtx, tenantId: Id<"tenants">, ref: BusinessRef): Promise<Business> {
  const b = await loadBusiness(ctx, ref);
  if (!b || b.doc.tenantId !== tenantId) throw new ConvexError({ code: NOT_FOUND[ref.kind] });
  return b;
}

const account = v.object({ method: v.union(v.literal("gcash"), v.literal("maya"), v.literal("bank")), accountName: v.string(), accountNumber: v.string() });

/** Totals of every payout so far: kept on the latest payout (older payouts are summed once). */
async function paidSoFar(ctx: QueryCtx, businessId: BusinessRef["id"]): Promise<{ totals: PaidTotals; count: number; latest: Doc<"businessPayouts"> | null }> {
  const latest = await ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", businessId)).order("desc").first();
  if (!latest) return { totals: NO_PAYOUTS, count: 0, latest: null };
  if (latest.runningTotals && latest.sequence !== undefined) return { totals: latest.runningTotals, count: latest.sequence, latest };
  // Payouts sent before running totals existed.
  const all = await ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", businessId)).take(1000);
  return { totals: all.reduce((t, p) => addPayout(t, p), NO_PAYOUTS), count: all.length, latest };
}

/** What changed since the last payout, plus the running totals: reads stay small over the years. */
async function ledger(ctx: QueryCtx, businessId: BusinessRef["id"]) {
  const [unpaid, held, owed, paid] = await Promise.all([
    ctx.db.query("gatewayCharges").withIndex("by_businessId_and_status_and_payoutId", (q) => q.eq("business.id", businessId).eq("status", "released").eq("payoutId", undefined)).take(MAX_OPEN_ROWS),
    ctx.db.query("gatewayCharges").withIndex("by_businessId_and_status_and_payoutId", (q) => q.eq("business.id", businessId).eq("status", "held")).take(MAX_OPEN_ROWS),
    ctx.db.query("businessDeductions").withIndex("by_businessId_and_status", (q) => q.eq("business.id", businessId).eq("status", "pending")).take(MAX_OPEN_ROWS),
    paidSoFar(ctx, businessId),
  ]);
  const statement = runningStatement(
    paid.totals,
    unpaid.map((c) => ({ id: c._id, status: c.status, businessShare: c.businessShare, refunded: c.refunded })),
    owed.map((d) => ({ ...(d.chargeId ? { chargeId: d.chargeId } : {}), amount: d.amount, status: "pending" as const })),
    held.reduce((sum, c) => sum + c.businessShare, 0),
  );
  return { unpaid, owed, paid, statement, truncated: unpaid.length === MAX_OPEN_ROWS || owed.length === MAX_OPEN_ROWS };
}

/** Until when payouts wait after the owner changed the payout account (null: not on hold). */
function accountHoldUntil(r: BusinessDoc, now = Date.now()) {
  const until = r.payoutAccountChangedAt === undefined ? null : r.payoutAccountChangedAt + ACCOUNT_CHANGE_HOLD_MS;
  return until !== null && until > now ? until : null;
}


const masked = (a: Doc<"businessPayouts">["account"]) => ({ method: a.method, accountName: a.accountName, accountNumber: `••••${a.accountNumber.slice(-4)}` });

/** Per-order lines, payouts and totals: the restaurant's own statement and the admin's view of it. */
async function statementView(ctx: QueryCtx, b: Business) {
  const r = b.doc;
  const { owed, paid, statement } = await ledger(ctx, r._id);
  return {
    business: { kind: b.kind, _id: r._id, name: b.name },
    /** Kept for the restaurant console. */
    restaurant: { _id: r._id, name: b.name },
    totals: statement,
    payoutCount: paid.count,
    account: r.payoutAccount ? masked(r.payoutAccount) : null,
    paused: r.payoutsPaused ? { reason: r.payoutsPaused.reason, at: r.payoutsPaused.at } : null,
    accountOnHoldUntil: accountHoldUntil(r),
    pendingDeductions: owed.map((d) => ({ amount: d.amount, reason: d.reason, at: d._creationTime, pickup: d.bookingId !== undefined })),
    /** Pick-ups and refunds owed to Kadao not settled yet: taken from the next payout, or paid directly. */
    owedTotal: owed.reduce((sum, d) => sum + d.amount, 0),
  };
}

/** One statement line: what the charge was, what the restaurant earned on it, any refund owed, its payout. */
async function lineOf(ctx: QueryCtx, c: Doc<"gatewayCharges">) {
  let label = "Payment";
  if (c.subject.kind === "restaurantOrder") {
    const o = await ctx.db.get("restaurantOrders", c.subject.id);
    label = o ? `Order ${o.code} · ${o.date}${o.status === "no_show" ? " · no-show" : ""}` : "Order";
  } else if (c.subject.kind === "stay") {
    const stay = await ctx.db.get("resortBookings", c.subject.id);
    label = stay ? `Stay deposit · ${stay.checkIn} to ${stay.checkOut}` : "Stay deposit";
  } else if (c.subject.kind === "event") {
    const e = await ctx.db.get("restaurantEvents", c.subject.id);
    label = e ? `Event deposit · ${e.occasion} · ${e.date}` : "Event deposit";
  } else if (c.subject.kind === "guide") {
    const g = await ctx.db.get("guideBookings", c.subject.id);
    label = g ? `Late-cancelled tour · ${g.date}` : "Late-cancelled tour";
  }
  const deducted = (await ctx.db.query("businessDeductions").withIndex("by_chargeId", (q) => q.eq("chargeId", c._id)).take(20)).reduce((s, d) => s + d.amount, 0);
  const payout = c.payoutId ? await ctx.db.get("businessPayouts", c.payoutId) : null;
  return {
    chargeId: c._id, at: c._creationTime, label, status: c.status, share: c.businessShare,
    earned: chargeEarned({ id: c._id, status: c.status, businessShare: c.businessShare, refunded: c.refunded }, deducted),
    deducted, payout: payout?.reference ?? null,
  };
}

/** The business whose statement is read: the owner's own, or any of the tenant's (staff, with `business`). */
async function statementBusiness(ctx: QueryCtx, ref: BusinessRef | undefined): Promise<Business> {
  if (ref === undefined) return (await ownBusiness(ctx)).b;
  const me = await requirePermission(ctx, "payout:manage");
  return await businessFor(ctx, me.tenantId, ref);
}

/** Orders and deposits of a statement, newest first (refunded-in-full charges left out). */
export const linesPage = query({
  args: { restaurantId: v.optional(v.id("restaurants")), business: v.optional(businessRef), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { restaurantId, business, paginationOpts }) => {
    const r = (await statementBusiness(ctx, business ?? (restaurantId ? { kind: "restaurant", id: restaurantId } : undefined))).doc;
    const result = await ctx.db.query("gatewayCharges").withIndex("by_businessId", (q) => q.eq("business.id", r._id))
      .filter((q) => q.neq(q.field("status"), "refunded"))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 50), maximumRowsRead: 500 });
    return { ...result, page: await Promise.all(result.page.map((c) => lineOf(ctx, c))) };
  },
});

/** Payouts sent to the restaurant, newest first. */
export const payoutsPage = query({
  args: { restaurantId: v.optional(v.id("restaurants")), business: v.optional(businessRef), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { restaurantId, business, paginationOpts }) => {
    const r = (await statementBusiness(ctx, business ?? (restaurantId ? { kind: "restaurant", id: restaurantId } : undefined))).doc;
    const result = await ctx.db.query("businessPayouts").withIndex("by_businessId", (q) => q.eq("business.id", r._id))
      .order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 25) });
    return {
      ...result,
      page: result.page.map((p) => ({ _id: p._id, at: p._creationTime, amount: p.amount, gross: p.gross, deductions: p.deductions, charges: p.charges, reference: p.reference, account: masked(p.account) })),
    };
  },
});

// ───────────────────────── owner ─────────────────────────

/** The signed-in owner's business: the restaurant or the resort of the active role. */
async function ownBusiness(ctx: QueryCtx): Promise<{ me: Doc<"profiles">; b: Business }> {
  const me = await requireProfile(ctx);
  if (me.activeRole === "resort") {
    const { resort } = await ownResort(ctx);
    return { me, b: await asBusiness(ctx, { kind: "resort", doc: resort }) };
  }
  if (me.activeRole === "guide") {
    const guide = await ctx.db.query("guides").withIndex("by_profileId", (q) => q.eq("profileId", me._id)).first();
    if (!guide) throw new ConvexError({ code: "guide_not_found" });
    return { me, b: await asBusiness(ctx, { kind: "guide", doc: guide }) };
  }
  await requirePermission(ctx, "restaurant:manage_listing");
  const r = await ctx.db.query("restaurants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).first();
  if (!r) throw new ConvexError({ code: "restaurant_not_found" });
  return { me, b: await asBusiness(ctx, { kind: "restaurant", doc: r }) };
}

/** The owner's statement: earned, refunds owed, held, paid out and pending, per line and per payout. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const { b } = await ownBusiness(ctx);
    return await statementView(ctx, b);
  },
});

/** Where payouts go. Only the owner sets it; Kadao sees it masked except when sending. */
export const setAccount = mutation({
  args: { account },
  returns: v.null(),
  handler: async (ctx, { account: a }) => {
    const { me, b } = await ownBusiness(ctx);
    await changePayoutAccount(ctx, me, b, a);
    return null;
  },
});

// ───────────────────────── admin ─────────────────────────

/** Every restaurant and resort with money on Kadao: totals, whether it can be paid, open disputes. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const me = await requirePermission(ctx, "payout:manage");
    const businesses: Business[] = await Promise.all([
      ...(await ctx.db.query("restaurants").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).take(200)).map((doc) => asBusiness(ctx, { kind: "restaurant", doc })),
      ...(await ctx.db.query("resorts").withIndex("by_tenantId", (q) => q.eq("tenantId", me.tenantId)).take(200)).map((doc) => asBusiness(ctx, { kind: "resort", doc })),
      ...(await ctx.db.query("guides").withIndex("by_tenantId_and_status", (q) => q.eq("tenantId", me.tenantId)).take(200)).map((doc) => asBusiness(ctx, { kind: "guide", doc })),
    ]);
    const rows = [];
    for (const b of businesses) {
      const r = b.doc;
      const { statement, paid } = await ledger(ctx, r._id);
      const last = paid.latest;
      if (statement.earned === 0 && statement.held === 0 && statement.deductions === 0 && !last) continue;
      const disputes = b.kind === "restaurant"
        ? (await ctx.db.query("restaurantClaims").withIndex("by_restaurantId_and_status", (q) => q.eq("restaurantId", b.doc._id).eq("status", "escalated")).take(20)).length
        : 0;
      rows.push({
        _id: r._id, kind: b.kind, business: refOf(b), name: b.name, totals: statement, hasAccount: !!r.payoutAccount,
        paused: r.payoutsPaused ? { reason: r.payoutsPaused.reason } : null, openDisputes: disputes,
        lastPayout: last ? { at: last._creationTime, amount: last.amount, reference: last.reference } : null,
        accountOnHoldUntil: accountHoldUntil(r),
      });
    }
    return rows.sort((a, b) => b.totals.pending - a.totals.pending);
  },
});

export const statement = query({
  args: { restaurantId: v.optional(v.id("restaurants")), business: v.optional(businessRef) },
  handler: async (ctx, { restaurantId, business }) => {
    const me = await requirePermission(ctx, "payout:manage");
    const ref = business ?? (restaurantId ? { kind: "restaurant" as const, id: restaurantId } : null);
    if (!ref) throw new ConvexError({ code: "restaurant_not_found" });
    const b = await businessFor(ctx, me.tenantId, ref);
    // Staff send the money, so they (and only they) see the full account number.
    return { ...(await statementView(ctx, b)), sendTo: b.doc.payoutAccount ?? null };
  },
});

/**
 * Record a payout staff sent: every released share not paid before, minus the deductions owed. The
 * amount must be what is pending now, with the transfer's reference. Refused for one's own business, while payouts are paused, without a payout account, or when nothing is owed.
 */
export const send = mutation({
  args: { restaurantId: v.optional(v.id("restaurants")), business: v.optional(businessRef), amount: v.number(), reference: v.string() },
  returns: v.object({ amount: v.number(), reference: v.string() }),
  handler: async (ctx, { restaurantId, business, amount: sentAmount, reference: rawReference }) => {
    const me = await requirePermission(ctx, "payout:manage");
    const ref = business ?? (restaurantId ? { kind: "restaurant" as const, id: restaurantId } : null);
    if (!ref) throw new ConvexError({ code: "restaurant_not_found" });
    const b = await businessFor(ctx, me.tenantId, ref);
    const r = b.doc;
    if (b.ownerId === me._id) throw new ConvexError({ code: "own_payment" });
    if (r.payoutsPaused) throw new ConvexError({ code: "payouts_paused" });
    if (!r.payoutAccount) throw new ConvexError({ code: "no_payout_account" });
    const holdUntil = accountHoldUntil(r);
    if (holdUntil !== null) throw new ConvexError({ code: "payout_account_on_hold", until: holdUntil });
    const { unpaid, owed, paid } = await ledger(ctx, r._id);
    const dedByCharge = new Map<string, number>();
    for (const d of owed) if (d.chargeId) dedByCharge.set(d.chargeId, (dedByCharge.get(d.chargeId) ?? 0) + d.amount);
    const gross = unpaid.reduce((s, c) => s + chargeEarned({ id: c._id, status: c.status, businessShare: c.businessShare, refunded: c.refunded }, dedByCharge.get(c._id) ?? 0), 0);
    const owedTotal = owed.reduce((s, d) => s + d.amount, 0);
    const amount = gross - owedTotal;
    if (amount <= 0) throw new ConvexError({ code: "nothing_to_pay_out", pending: amount });
    // An order served or refunded since the admin opened the page changes what is owed.
    if (sentAmount !== amount) throw new ConvexError({ code: "settlement_amount_changed", owed: amount });
    const reference = rawReference.trim();
    if (reference.length < 3 || reference.length > 80) throw new ConvexError({ code: "invalid_reference" });
    const sequence = paid.count + 1;
    const payoutId = await ctx.db.insert("businessPayouts", {
      tenantId: r.tenantId, business: refOf(b), amount, gross, deductions: owedTotal, charges: unpaid.length,
      account: r.payoutAccount, reference, sentBy: me._id, sequence,
      runningTotals: addPayout(paid.totals, { amount, gross, deductions: owedTotal }),
    });
    for (const c of unpaid) await ctx.db.patch("gatewayCharges", c._id, { payoutId });
    for (const d of owed) await ctx.db.patch("businessDeductions", d._id, { status: "deducted", payoutId });
    await audit(ctx, {
      tenantId: r.tenantId, actorId: me._id, action: "payout.sent", entity: "businessPayouts", entityId: payoutId,
      detail: `${b.name}: ${formatPesoExact(amount)} (${formatPesoExact(gross)} earned − ${formatPesoExact(owedTotal)} refunds) to ${ACCOUNT_LABEL[r.payoutAccount.method]} ••••${r.payoutAccount.accountNumber.slice(-4)}, ref ${reference}`,
    });
    if (b.ownerId) {
      await addNotification(ctx, {
        tenantId: r.tenantId, profileId: b.ownerId, title: "Payout sent",
        body: `${formatPesoExact(amount)} was sent to your ${ACCOUNT_LABEL[r.payoutAccount.method]} (${formatPesoExact(gross)} earned${owedTotal ? ` − ${formatPesoExact(owedTotal)} refunds` : ""}). Reference ${reference}.`,
      });
    }
    return { amount, reference };
  },
});

const directMethod = v.union(v.literal("cash"), v.literal("gcash"), v.literal("maya"), v.literal("bank"));
const DIRECT_LABEL = { cash: "cash", gcash: "GCash", maya: "Maya", bank: "bank transfer" } as const;

/**
 * The business paid Kadao what it owes directly (pick-ups a resort booked, refunds it owes back) because
 * its payouts do not cover it. Settles every pending deduction; the amount must match what is owed now,
 * so nothing is counted twice.
 */
export const recordDirectPayment = mutation({
  args: { business: businessRef, amount: v.number(), method: directMethod, reference: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "payout:manage");
    const b = await businessFor(ctx, me.tenantId, args.business);
    if (b.ownerId === me._id) throw new ConvexError({ code: "own_payment" });
    const reference = args.reference.trim();
    if (reference.length < 3 || reference.length > 80) throw new ConvexError({ code: "invalid_reference" });
    const owed = await ctx.db.query("businessDeductions").withIndex("by_businessId_and_status", (q) => q.eq("business.id", b.doc._id).eq("status", "pending")).take(MAX_OPEN_ROWS);
    const total = owed.reduce((sum, d) => sum + d.amount, 0);
    if (total <= 0) throw new ConvexError({ code: "nothing_to_settle" });
    if (args.amount !== total) throw new ConvexError({ code: "settlement_amount_changed", owed: total });
    const at = Date.now();
    for (const d of owed) await ctx.db.patch("businessDeductions", d._id, { status: "paid_direct", paidDirect: { method: args.method, reference, at, by: me._id } });
    await audit(ctx, {
      tenantId: me.tenantId, actorId: me._id, action: "payout.direct_payment", entity: BUSINESS_TABLE[b.kind], entityId: b.doc._id,
      detail: `${b.name} paid ${formatPesoExact(total)} for ${owed.length} item${owed.length === 1 ? "" : "s"} by ${DIRECT_LABEL[args.method]}, ref ${reference}`,
    });
    if (b.ownerId) {
      await addNotification(ctx, {
        tenantId: me.tenantId, profileId: b.ownerId, title: "Payment to Kadao recorded",
        body: `Kadao recorded your payment of ${formatPesoExact(total)} by ${DIRECT_LABEL[args.method]} (reference ${reference}). Your statement is settled.`,
      });
    }
    return null;
  },
});

/** Pause or resume a restaurant's payouts (for example during an open dispute). */
export const setPaused = mutation({
  args: { restaurantId: v.optional(v.id("restaurants")), business: v.optional(businessRef), paused: v.boolean(), reason: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "payout:manage");
    const ref = args.business ?? (args.restaurantId ? { kind: "restaurant" as const, id: args.restaurantId } : null);
    if (!ref) throw new ConvexError({ code: "restaurant_not_found" });
    const b = await businessFor(ctx, me.tenantId, ref);
    const r = b.doc;
    if (args.paused) {
      const reason = (args.reason ?? "").trim();
      if (reason.length < 3 || reason.length > 300) throw new ConvexError({ code: "invalid_reason" });
      await patchBusiness(ctx, b, { payoutsPaused: { reason, at: Date.now(), by: me._id } });
      await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "payout.paused", entity: BUSINESS_TABLE[b.kind], entityId: r._id, detail: reason });
    } else {
      await patchBusiness(ctx, b, { payoutsPaused: undefined });
      await audit(ctx, { tenantId: r.tenantId, actorId: me._id, action: "payout.resumed", entity: BUSINESS_TABLE[b.kind], entityId: r._id });
    }
    return null;
  },
});
