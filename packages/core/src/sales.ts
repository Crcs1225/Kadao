import type { Centavos } from "./money";

/**
 * Sales: what Kadao collects online and what it keeps. Private charters (2026-12-07) are paid in full
 * online, fare included, and the driver's share is paid out to them; older cash-fare trips report the
 * fare only so the totals can be reconciled.
 *
 * A booking's online payment can end in three ways:
 * - pending: paid, the trip is still open (not earned yet);
 * - earned: the trip was completed, or the tourist did not show (the money is kept and split);
 * - refunded: cancelled, the money went back to the tourist (to GCash or Maya, or as credit if they chose it).
 * A resort pick-up is billed to the resort only once it is earned (businessDeductions), so a cancelled
 * one was never collected and counts as unpaid.
 */

export type SaleMethod = "gcash" | "maya" | "credit" | "resort";
export type SaleState = "unpaid" | "pending" | "earned" | "refunded";
export type SaleBookingStatus = "pending_payment" | "offering" | "accepted" | "in_progress" | "completed" | "cancelled" | "no_show";

export interface SaleInput {
  /** Tenant-local date (YYYY-MM-DD) the booking was made. */
  date: string;
  kind: "ride" | "tour";
  status: SaleBookingStatus;
  bookingFee: Centavos;
  /** The driver's fare: cash to the driver, or paid online with the booking when `prepaid`. */
  fare: Centavos;
  /** Private charter (2026-12-07): the fare was paid online to Kadao and is paid out to the driver. */
  prepaid?: boolean;
  /** Fare plus the driver's part of the booking fee. */
  driverShare: Centavos;
  platformShare: Centavos;
  /** Confirmed overtime, cash to the driver. */
  overtime: Centavos;
  /** A booked charter the tourist cancelled late: what the driver and Kadao kept (the rest was refunded). */
  lateCancel?: { driverFee: Centavos; kadaoKeeps: Centavos };
  /** The successful payment of the booking fee, if any. */
  payment: { method: SaleMethod; amount: Centavos; creditApplied: Centavos } | null;
}

/**
 * What Kadao owes the driver for a trip. A cash-fare trip (older TODA model): only their part of the
 * booking fee (the fare went to them in cash). A prepaid private charter (2026-12-07): the whole
 * driver share, fare included, since the tourist paid everything to Kadao.
 */
export const driverFeeShareOf = (q: { driverShare: Centavos; fare: Centavos; prepaid?: boolean }): Centavos =>
  q.prepaid ? q.driverShare : Math.max(0, q.driverShare - q.fare);

export function saleState(s: SaleInput): SaleState {
  if (!s.payment) return "unpaid";
  if (s.status === "cancelled") return s.payment.method === "resort" ? "unpaid" : "refunded";
  if (s.status === "completed" || s.status === "no_show") return "earned";
  return "pending";
}

/** Fee value of a payment: what was charged plus the credit the tourist used. */
const feeValue = (p: NonNullable<SaleInput["payment"]>) => p.amount + p.creditApplied;

export interface SalesTotals {
  paidBookings: number;
  /** Every booking fee (and deposit) charged online, with credit or by a resort, before refunds. */
  feesCharged: Centavos;
  /** New money in: GCash and Maya. */
  collectedOnline: Centavos;
  paidWithCredit: Centavos;
  paidByResorts: Centavos;
  refunded: Centavos;
  /** feesCharged − refunded. */
  netFees: Centavos;
  /** Fees on trips still open: not earned yet. */
  pendingFees: Centavos;
  /** Kadao's part of earned bookings: its part of the fee plus its commission. */
  platformRevenue: Centavos;
  /** Drivers' part of earned fees (fee-share payouts). */
  driverFeeShare: Centavos;
  /** Fares and overtime paid in cash to drivers on completed trips (not collected by Kadao). */
  cashToDrivers: Centavos;
  byMethod: Record<SaleMethod, Centavos>;
  byState: Record<Exclude<SaleState, "unpaid">, number>;
  byKind: Record<"ride" | "tour", { bookings: number; netFees: Centavos; platformRevenue: Centavos }>;
}

const emptyTotals = (): SalesTotals => ({
  paidBookings: 0, feesCharged: 0, collectedOnline: 0, paidWithCredit: 0, paidByResorts: 0, refunded: 0, netFees: 0,
  pendingFees: 0, platformRevenue: 0, driverFeeShare: 0, cashToDrivers: 0,
  byMethod: { gcash: 0, maya: 0, credit: 0, resort: 0 },
  byState: { pending: 0, earned: 0, refunded: 0 },
  byKind: { ride: { bookings: 0, netFees: 0, platformRevenue: 0 }, tour: { bookings: 0, netFees: 0, platformRevenue: 0 } },
});

/** Revenue Kadao keeps from one sale (0 until earned; its booking fee on a late cancellation). */
export function saleRevenue(s: SaleInput): Centavos {
  const state = saleState(s);
  if (state === "earned") return s.platformShare;
  return state === "refunded" ? s.lateCancel?.kadaoKeeps ?? 0 : 0;
}

/** What went back to the tourist on a cancelled sale: everything, less what a late cancellation kept. */
const refundedOf = (s: SaleInput, fee: Centavos) =>
  Math.max(0, fee - (s.lateCancel ? s.lateCancel.driverFee + s.lateCancel.kadaoKeeps : 0));

export function summarizeSales(sales: readonly SaleInput[]): SalesTotals {
  const t = emptyTotals();
  for (const s of sales) {
    const state = saleState(s);
    if (state === "unpaid" || !s.payment) continue;
    const p = s.payment;
    const fee = feeValue(p);
    const refunded = state === "refunded" ? refundedOf(s, fee) : 0;
    const revenue = saleRevenue(s);

    t.paidBookings++;
    t.byState[state]++;
    t.feesCharged += fee;
    if (p.method === "gcash" || p.method === "maya") t.collectedOnline += p.amount;
    if (p.method === "resort") t.paidByResorts += p.amount;
    t.paidWithCredit += p.creditApplied;
    // Money charged per method, plus all credit used (a credit-only payment has amount 0).
    if (p.method !== "credit") t.byMethod[p.method] += p.amount;
    t.byMethod.credit += p.creditApplied;
    t.refunded += refunded;
    if (state === "pending") t.pendingFees += fee;
    t.platformRevenue += revenue;
    if (state === "earned") t.driverFeeShare += driverFeeShareOf(s);
    if (state === "refunded") t.driverFeeShare += s.lateCancel?.driverFee ?? 0;
    if (s.status === "completed") t.cashToDrivers += (s.prepaid ? 0 : s.fare) + s.overtime;

    const k = t.byKind[s.kind];
    k.bookings++;
    k.netFees += fee - refunded;
    k.platformRevenue += revenue;
  }
  t.netFees = t.feesCharged - t.refunded;
  return t;
}

/** Net fees and revenue per day, for the given tenant-local dates (others are ignored). */
export function salesByDay(sales: readonly SaleInput[], dates: readonly string[]) {
  const days = dates.map((date) => ({ date, netFees: 0 as Centavos, platformRevenue: 0 as Centavos, bookings: 0 }));
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const s of sales) {
    const day = byDate.get(s.date);
    const state = saleState(s);
    if (!day || state === "unpaid" || !s.payment) continue;
    day.bookings++;
    day.netFees += state === "refunded" ? feeValue(s.payment) - refundedOf(s, feeValue(s.payment)) : feeValue(s.payment);
    day.platformRevenue += saleRevenue(s);
  }
  return days;
}
