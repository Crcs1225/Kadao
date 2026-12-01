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
