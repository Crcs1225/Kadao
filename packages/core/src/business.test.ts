import { describe, expect, it } from "vitest";

import { datesEnding, earnedByDay, summarizeBusinessCharges } from "./business";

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
  });

  it("groups what was earned by day and ignores other days", () => {
    expect(earnedByDay([
      { date: "2026-11-30", amount: 50_000 },
      { date: "2026-11-30", amount: 20_000 },
      { date: "2026-11-01", amount: 10_000 },
    ], ["2026-11-29", "2026-11-30"])).toEqual([{ date: "2026-11-29", count: 0, amount: 0 }, { date: "2026-11-30", count: 2, amount: 70_000 }]);
  });
});
