import type { Centavos } from "./money";

/**
 * A business's (restaurant or resort) online takings through the gateway split. The business
 * share of each charge is:
 * - held: paid by the guest, waiting until the meal is served or the stay is completed;
 * - released: earned by the business (paid out once the real gateway is connected, Q18);
 * - refunded: returned to the guest, so nothing for the business.
 * Kadao's fee is never part of these numbers.
 */
export interface BusinessCharge {
  status: "held" | "released" | "refunded";
  businessShare: Centavos;
  /** Returned to the guest. On a released charge, a partial refund taken out of the business share. */
  refunded?: Centavos;
}

export interface BusinessTakings {
  held: Centavos;
  released: Centavos;
  refunds: number;
}

/** The `days` tenant-local dates ending with `today`, oldest first. */
export function datesEnding(today: string, days: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(end) || !Number.isInteger(days) || days < 1) return [];
  return Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

export function summarizeBusinessCharges(charges: readonly BusinessCharge[]): BusinessTakings {
  let held = 0, released = 0, refunds = 0;
  for (const c of charges) {
    if (c.status === "refunded") refunds++;
    else if (c.status === "held") held += c.businessShare;
    else {
      released += c.businessShare - (c.refunded ?? 0);
      if (c.refunded) refunds++;
    }
  }
  return { held, released, refunds };
}

/**
 * What the business earned each day: one entry per order served or stay completed (tenant-local
 * date it was done, and the business share). Dates outside `dates` are ignored.
 */
export function earnedByDay(earned: readonly { date: string; amount: Centavos }[], dates: readonly string[]) {
  const byDay = dates.map((date) => ({ date, count: 0, amount: 0 as Centavos }));
  const day = new Map(byDay.map((d) => [d.date, d]));
  for (const e of earned) {
    const d = day.get(e.date);
    if (d) {
      d.count++;
      d.amount += e.amount;
    }
  }
  return byDay;
}

/**
 * Q22 partial stay refunds: the admin can send back only part of a held deposit (for example when the
 * place's cancellation policy keeps some of it). The part goes back to the guest's original method,
 * the rest is released to the place, and Kadao keeps its fee. A full refund is a separate action.
 */
export const partialRefundValid = (businessShare: Centavos, amount: Centavos) =>
  Number.isInteger(amount) && amount > 0 && amount < businessShare;

// ───────────────────────── statements and payouts (P2-15) ─────────────────────────

export interface StatementCharge {
  id: string;
  status: "held" | "released" | "refunded";
  businessShare: Centavos;
  /** Refunded to the customer's method so far (before and after release). */
  refunded: Centavos;
  /** The payout that paid this charge out, if any. */
  payoutId?: string | null;
}
/** A claim refund owed on a charge, or (no charge) a resort pick-up. Paid-direct deductions are left out of statements. */
export interface StatementDeduction { chargeId?: string; amount: Centavos; status: "pending" | "deducted" }

/**
 * What a business earned from one charge once it was released: its share minus what was refunded
 * before release. Refunds after release (P2-14 claims) are deductions, counted separately.
 */
export function chargeEarned(c: StatementCharge, deductedOnCharge: Centavos): Centavos {
  return c.status === "released" ? c.businessShare - (c.refunded - deductedOnCharge) : 0;
}

/**
 * P2-15 statement of a business. Earned = released shares; deductions = claim refunds it owes
 * back; paid out = payouts sent; pending = earned not paid out yet − deductions not taken yet;
 * held = shares of orders not served yet (not earned). Always: earned − deductions = paid out + pending
 * (TC-P2-15-01). Pending can be negative: the business owes Kadao until its next earnings.
 */
export function businessStatement(charges: readonly StatementCharge[], deductions: readonly StatementDeduction[], payouts: readonly { amount: Centavos }[]) {
  const byCharge = new Map<string, number>();
  for (const d of deductions) if (d.chargeId) byCharge.set(d.chargeId, (byCharge.get(d.chargeId) ?? 0) + d.amount);
  let earned = 0, held = 0, unpaid = 0;
  for (const c of charges) {
    if (c.status === "held") held += c.businessShare;
    const e = chargeEarned(c, byCharge.get(c.id) ?? 0);
    earned += e;
    if (!c.payoutId) unpaid += e;
  }
  const deducted = deductions.reduce((s, d) => s + d.amount, 0);
  const pendingDeductions = deductions.filter((d) => d.status === "pending").reduce((s, d) => s + d.amount, 0);
  const paidOut = payouts.reduce((s, p) => s + p.amount, 0);
  const pending = unpaid - pendingDeductions;
  return { earned, deductions: deducted, paidOut, pending, held, reconciles: earned - deducted === paidOut + pending };
}

/** What all payouts so far added up to (kept on each payout as a running total). */
export interface PaidTotals { amount: Centavos; gross: Centavos; deductions: Centavos }
export const NO_PAYOUTS: PaidTotals = { amount: 0, gross: 0, deductions: 0 };

/** The running totals after one more payout. */
export const addPayout = (before: PaidTotals, payout: PaidTotals): PaidTotals => ({
  amount: before.amount + payout.amount, gross: before.gross + payout.gross, deductions: before.deductions + payout.deductions,
});

/**
 * The same statement as `businessStatement`, built from what changes after the last payout only:
 * the running totals of the payouts sent, the released charges not paid out yet, the deductions not
 * taken yet and the held shares. Reads stay small however long the business has been on Kadao.
 * A charge paid out keeps the earned amount it was paid on, so earned = paid gross + unpaid earned.
 */
export function runningStatement(paid: PaidTotals, unpaid: readonly StatementCharge[], pendingDeductions: readonly StatementDeduction[], held: Centavos) {
  const byCharge = new Map<string, number>();
  for (const d of pendingDeductions) if (d.chargeId) byCharge.set(d.chargeId, (byCharge.get(d.chargeId) ?? 0) + d.amount);
  const unpaidEarned = unpaid.reduce((s, c) => s + chargeEarned(c, byCharge.get(c.id) ?? 0), 0);
  const owed = pendingDeductions.reduce((s, d) => s + d.amount, 0);
  const earned = paid.gross + unpaidEarned;
  const deductions = paid.deductions + owed;
  const pending = unpaidEarned - owed;
  return { earned, deductions, paidOut: paid.amount, pending, held, reconciles: earned - deductions === paid.amount + pending };
}
