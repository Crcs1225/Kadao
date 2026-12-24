import { saleRevenue, saleState, salesByDay, summarizeSales, type SaleInput } from "@kadao/core";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission } from "./lib/auth";
import { confirmedExtras } from "./lib/booking";
import { DAY_MS, localDate } from "./lib/time";
import { PAYABLE_NAMES } from "./lib/payableKinds";

/**
 * Sales reports for admins and super admins: booking fees collected online, refunds (to the original method or credit),
 * Kadao's revenue and drivers' fee shares. Read-only: payments are never edited here (refunds
 * go through the cancellation and accountant flows so the ledger stays consistent).
 * The rules live in packages/core/src/sales.ts.
 */

/** Bookings read per report at most; reports beyond this are marked `limited`. */
const LIMIT = 2000;
const EXPORT_CAP = 5000;

function toSale(b: Doc<"bookings">, payment: Doc<"payments"> | null): SaleInput {
  return {
    date: localDate(payment?._creationTime ?? b._creationTime),
    kind: b.kind,
    status: b.status,
    bookingFee: b.quote.bookingFee,
    fare: b.quote.fare,
    ...(b.quote.prepaid ? { prepaid: true } : {}),
    ...(b.lateCancel ? { lateCancel: { driverFee: b.lateCancel.driverFee, kadaoKeeps: b.lateCancel.kadaoKeeps } } : {}),
    driverShare: b.quote.driverShare,
    platformShare: b.quote.platformShare,
    overtime: confirmedExtras(b),
    payment: payment ? { method: payment.method, amount: payment.amount, creditApplied: payment.creditApplied } : null,
  };
}

function window(onDate: string, days: number) {
  const today = Date.parse(`${onDate}T00:00:00+08:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate) || !Number.isFinite(today) || localDate(today) !== onDate) throw new ConvexError({ code: "invalid_date" });
  const start = today - (days - 1) * DAY_MS;
  return { start, end: today + DAY_MS, dates: Array.from({ length: days }, (_, i) => localDate(start + i * DAY_MS)) };
}

/** Totals, daily trend and top sellers for payments recorded in the last `days` Manila days. */
export const summary = query({
  args: { days: v.union(v.literal(1), v.literal(7), v.literal(30), v.literal(90)), onDate: v.string() },
  handler: async (ctx, { days, onDate }) => {
    const { tenantId } = await requirePermission(ctx, "sales:view");
    const { start, end, dates } = window(onDate, days);
    const [payments, unpaid] = await Promise.all([
      ctx.db.query("payments").withIndex("by_tenantId_and_status", (q) =>
        q.eq("tenantId", tenantId).eq("status", "paid").gte("_creationTime", start).lt("_creationTime", end))
        .order("desc").take(LIMIT + 1),
      ctx.db.query("bookings").withIndex("by_tenantId_and_status", (q) =>
        q.eq("tenantId", tenantId).eq("status", "pending_payment").gte("_creationTime", start).lt("_creationTime", end))
        .order("desc").take(LIMIT + 1),
    ]);
    const sales: SaleInput[] = unpaid.slice(0, LIMIT).map((booking) => toSale(booking, null));
    const top = new Map<string, { label: string; bookings: number; netFees: number }>();
    const tourNames = new Map<string, string>();
    const places = new Map<string, string>();
    for (const payment of payments.slice(0, LIMIT)) {
      const b = await ctx.db.get("bookings", payment.bookingId);
      if (!b || b.tenantId !== tenantId) continue;
      const sale = toSale(b, payment);
      sales.push(sale);
      const state = saleState(sale);
      if (state === "unpaid" || !sale.payment) continue;
      let key = b.destinationSlug ?? "";
      let label = b.dropoffName ?? await destinationName(ctx, tenantId, b.destinationSlug, places) ?? "Other";
      if (b.tourId) {
        key = `tour:${b.tourId}`;
        if (!tourNames.has(b.tourId)) tourNames.set(b.tourId, (await ctx.db.get("tours", b.tourId))?.name ?? "Tour");
        label = tourNames.get(b.tourId)!;
      }
      const row = top.get(key) ?? { label, bookings: 0, netFees: 0 };
      row.bookings++;
      row.netFees += state === "refunded" ? 0 : sale.payment.amount + sale.payment.creditApplied;
      top.set(key, row);
    }

    // Restaurant pre-orders and stay deposits go through the gateway split: the business share is the
    // business's money; Kadao earns only its fee, and only on charges that were not refunded.
    const charges = await ctx.db.query("gatewayCharges").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start).lt("_creationTime", end)).take(LIMIT + 1);
    const marketplace = { orders: 0, stays: 0, events: 0, guides: 0, kadaoFees: 0, businessShare: 0, refunded: 0 };
    for (const c of charges.slice(0, LIMIT)) {
      marketplace[PAYABLE_NAMES[c.subject.kind].sales]++;
      if (c.status === "refunded") { marketplace.refunded += c.refunded; continue; }
      marketplace.kadaoFees += c.kadaoFee;
      // A partial refund came out of the business share (Q22).
      marketplace.businessShare += c.businessShare - c.refunded;
      marketplace.refunded += c.refunded;
    }

    // Guides are paid in cash at the tour; shown for context, never counted as Kadao revenue.
    const guideBookings = await ctx.db.query("guideBookings").withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId).gte("_creationTime", start).lt("_creationTime", end)).take(LIMIT + 1);
    const guideCash = guideBookings.slice(0, LIMIT).filter((g) => g.status === "completed").reduce((sum, g) => sum + g.quote.total, 0);

    return {
      days,
      totals: summarizeSales(sales),
      trend: salesByDay(sales, dates),
      top: [...top.values()].sort((a, b) => b.netFees - a.netFees || b.bookings - a.bookings).slice(0, 6),
      guideCash,
      marketplace,
      limited: payments.length > LIMIT || unpaid.length > LIMIT || guideBookings.length > LIMIT || charges.length > LIMIT,
    };
  },
});

// ───────────────────────── transactions ─────────────────────────

const filters = {
  method: v.optional(v.union(v.literal("gcash"), v.literal("maya"), v.literal("credit"), v.literal("resort"))),
  status: v.optional(v.union(v.literal("paid"), v.literal("failed"))),
  /** Inclusive range in ms since epoch. */
  from: v.optional(v.number()),
  to: v.optional(v.number()),
  /** Matches the tourist, the destination or tour, the booking id or the payment reference (within each page read). */
  search: v.optional(v.string()),
};
type Filters = { method?: Doc<"payments">["method"]; status?: "paid" | "failed"; from?: number; to?: number; search?: string };

function paymentsQuery(ctx: QueryCtx, tenantId: Id<"tenants">, f: Filters) {
  if (f.from !== undefined && f.to !== undefined && f.from > f.to) throw new ConvexError({ code: "invalid_range" });
  return ctx.db
    .query("payments")
    .withIndex("by_tenantId", (q) => q.eq("tenantId", tenantId))
    .order("desc")
    .filter((q) =>
      q.and(
        f.method ? q.eq(q.field("method"), f.method) : true,
        f.status ? q.eq(q.field("status"), f.status) : true,
        f.from !== undefined ? q.gte(q.field("_creationTime"), f.from) : true,
        f.to !== undefined ? q.lte(q.field("_creationTime"), f.to) : true,
      ),
    );
}

/** Older bookings kept only the destination's code: read its name, once per place. */
async function destinationName(ctx: QueryCtx, tenantId: Id<"tenants">, slug: string | null | undefined, seen: Map<string, string>) {
  if (!slug) return null;
  if (!seen.has(slug)) seen.set(slug, (await ctx.db.query("destinations").withIndex("by_tenantId_and_slug", (q) => q.eq("tenantId", tenantId).eq("slug", slug)).first())?.name ?? slug);
  return seen.get(slug)!;
}

/** Payment references are shown shortened: enough to find one in the provider's dashboard. */
const shortRef = (ref: string) => (ref.length <= 6 ? ref : `…${ref.slice(-6)}`);

async function transactionRows(ctx: QueryCtx, payments: Doc<"payments">[]) {
  const names = new Map<string, string>();
  const tours = new Map<string, string>();
  const places = new Map<string, string>();
  const rows = [];
  for (const p of payments) {
    const b = await ctx.db.get("bookings", p.bookingId);
    if (!names.has(p.profileId)) names.set(p.profileId, (await ctx.db.get("profiles", p.profileId))?.name ?? "Deleted account");
    let item = b?.dropoffName ?? (b && await destinationName(ctx, b.tenantId, b.destinationSlug, places)) ?? "—";
    if (b?.tourId) {
      if (!tours.has(b.tourId)) tours.set(b.tourId, (await ctx.db.get("tours", b.tourId))?.name ?? "Tour");
      item = tours.get(b.tourId)!;
    }
    const sale = b && p.status === "paid" ? toSale(b, p) : null;
    rows.push({
      _id: p._id,
      at: p._creationTime,
      bookingId: p.bookingId,
      kind: b?.kind ?? null,
      item,
      bookingStatus: b?.status ?? null,
      customer: names.get(p.profileId)!,
      method: p.method,
      status: p.status,
      charged: p.amount,
      creditApplied: p.creditApplied,
      fee: p.amount + p.creditApplied,
      state: sale ? saleState(sale) : ("failed" as const),
      revenue: sale ? saleRevenue(sale) : 0,
      reference: shortRef(p.reference),
    });
  }
  return rows;
}

type TransactionRow = Awaited<ReturnType<typeof transactionRows>>[number];

function matches(search: string | undefined, r: TransactionRow) {
  const needle = search?.trim().toLowerCase();
  if (!needle) return true;
  return [r.customer, r.item, r.bookingId, r.reference, r.method, r.state].some((x) => x.toLowerCase().includes(needle));
}

export const transactions = query({
  args: { paginationOpts: paginationOptsValidator, ...filters },
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "sales:view");
    const { paginationOpts, ...f } = args;
    const result = await paymentsQuery(ctx, me.tenantId, f).paginate(paginationOpts);
    const rows = await transactionRows(ctx, result.page);
    return { ...result, page: rows.filter((r) => matches(f.search, r)) };
  },
});

/** Up to EXPORT_CAP matching payments for a CSV download. */
export const exportTransactions = query({
  args: filters,
  handler: async (ctx, args) => {
    const me = await requirePermission(ctx, "sales:view");
    const payments = await paymentsQuery(ctx, me.tenantId, args).take(EXPORT_CAP + 1);
    const rows = await transactionRows(ctx, payments.slice(0, EXPORT_CAP));
    return { rows: rows.filter((r) => matches(args.search, r)), truncated: payments.length > EXPORT_CAP };
  },
});
