import { describe, expect, it } from "vitest";

import { addPayout, businessStatement, datesEnding, NO_PAYOUTS, runningStatement, earnedByDay, partialRefundValid, summarizeBusinessCharges } from "./business";

describe("business takings", () => {
  it("lists the days ending today, oldest first, across a month end", () => {
    expect(datesEnding("2026-12-02", 3)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(datesEnding("not a date", 3)).toEqual([]);
  });

  it("splits held and released shares and counts refunds apart", () => {
    expect(summarizeBusinessCharges([
      { status: "released", businessShare: 50_000 },
      { status: "held", businessShare: 20_000 },
      { status: "refunded", businessShare: 99_900 },
      { status: "released", businessShare: 10_000 },
    ])).toEqual({ held: 20_000, released: 60_000, refunds: 1 });
    // A partial refund comes out of the released share and counts as a refund.
    expect(summarizeBusinessCharges([{ status: "released", businessShare: 50_000, refunded: 20_000 }])).toEqual({ held: 0, released: 30_000, refunds: 1 });
  });

  it("a partial refund is some of the deposit, never none or all of it", () => {
    expect(partialRefundValid(100_000, 40_000)).toBe(true);
    expect(partialRefundValid(100_000, 0)).toBe(false);
    expect(partialRefundValid(100_000, 100_000)).toBe(false);
    expect(partialRefundValid(100_000, 10.5)).toBe(false);
  });

  it("groups what was earned by day and ignores other days", () => {
    expect(earnedByDay([
      { date: "2026-11-30", amount: 50_000 },
      { date: "2026-11-30", amount: 20_000 },
      { date: "2026-11-01", amount: 10_000 },
    ], ["2026-11-29", "2026-11-30"])).toEqual([{ date: "2026-11-29", count: 0, amount: 0 }, { date: "2026-11-30", count: 2, amount: 70_000 }]);
  });
});

describe("P2-15 business statement", () => {
  const charge = (id: string, status: "held" | "released" | "refunded", share: number, refunded = 0, payoutId: string | null = null) => ({ id, status, businessShare: share, refunded, payoutId });

  it("earned minus deductions always equals paid out plus pending, even when a refund comes after a payout", () => {
    const charges = [charge("a", "released", 10000, 0, "p1"), charge("b", "released", 20000, 3000), charge("c", "held", 5000), charge("d", "refunded", 7000, 7000)];
    const deductions = [{ chargeId: "b", amount: 3000, status: "pending" as const }];
    const s = businessStatement(charges, deductions, [{ amount: 10000 }]);
    expect(s).toEqual({ earned: 30000, deductions: 3000, paidOut: 10000, pending: 17000, held: 5000, reconciles: true });
    // A refund on an order already paid out leaves the business owing until its next earnings.
    const owing = businessStatement([charge("a", "released", 10000, 4000, "p1")], [{ chargeId: "a", amount: 4000, status: "pending" }], [{ amount: 10000 }]);
    expect(owing).toMatchObject({ earned: 10000, pending: -4000, reconciles: true });
  });

  it("the running statement matches the full one without reading paid-out history", () => {
    // Payout p1 paid charge a (10000 earned, nothing deducted); b is released, c held, a refund on a came after p1.
    const charges = [charge("a", "released", 10000, 4000, "p1"), charge("b", "released", 20000, 3000), charge("c", "held", 5000)];
    const deductions = [{ chargeId: "a", amount: 4000, status: "pending" as const }, { chargeId: "b", amount: 3000, status: "pending" as const }];
    const full = businessStatement(charges, deductions, [{ amount: 10000 }]);
    const paid = addPayout(NO_PAYOUTS, { amount: 10000, gross: 10000, deductions: 0 });
    expect(runningStatement(paid, [charges[1]!], deductions, 5000)).toEqual(full);
    expect(full).toMatchObject({ earned: 30000, deductions: 7000, pending: 13000, reconciles: true });
  });
});

