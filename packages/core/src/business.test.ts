import { describe, expect, it } from "vitest";

import { datesEnding, earnedByDay, partialRefundValid, summarizeBusinessCharges } from "./business";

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
