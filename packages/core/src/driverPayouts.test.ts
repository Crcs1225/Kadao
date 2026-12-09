import { describe, expect, it } from "vitest";

import { isDueForPayout, nextPayday, payWeekStart, splitPayouts } from "./driverPayouts";
import { pesos } from "./money";

const manila = (s: string) => Date.parse(`${s}+08:00`);

describe("driver pay weeks", () => {
  it("start on Monday 00:00 Manila time", () => {
    // 2026-12-09 is a Wednesday.
    expect(payWeekStart(manila("2026-12-09T15:30:00"))).toBe(manila("2026-12-07T00:00:00"));
    expect(payWeekStart(manila("2026-12-07T00:00:00"))).toBe(manila("2026-12-07T00:00:00"));
    // Sunday night still belongs to the week that started on Monday.
    expect(payWeekStart(manila("2026-12-13T23:59:00"))).toBe(manila("2026-12-07T00:00:00"));
    // Late Sunday in UTC is already Monday in Manila.
    expect(payWeekStart(Date.parse("2026-12-13T16:30:00Z"))).toBe(manila("2026-12-14T00:00:00"));
  });

  it("pay on the Monday after the week", () => {
    expect(nextPayday(manila("2026-12-09T15:30:00"))).toBe(manila("2026-12-14T00:00:00"));
  });

  it("TC-P1-16-01 four completed trips at ₱5 share accrue ₱20 due after the week ends", () => {
    const trips = [1, 2, 3, 4].map((d) => ({ at: manila(`2026-12-0${d}T10:00:00`), amount: pesos(5), settled: false }));
    // 2026-12-01..04 is Tuesday to Friday of the week of Nov 30.
    expect(splitPayouts(trips, manila("2026-12-05T12:00:00"))).toMatchObject({ due: 0, upcoming: pesos(20), upcomingTrips: 4 });
    expect(splitPayouts(trips, manila("2026-12-07T08:00:00"))).toMatchObject({ due: pesos(20), dueTrips: 4, upcoming: 0 });
  });

  it("totals reconcile: settled + due + upcoming = everything earned", () => {
    const now = manila("2026-12-09T12:00:00");
    const trips = [
      { at: manila("2026-11-25T10:00:00"), amount: pesos(120), settled: true },
      { at: manila("2026-12-02T10:00:00"), amount: pesos(85), settled: false },
      { at: manila("2026-12-08T10:00:00"), amount: pesos(60), settled: false },
      { at: manila("2026-12-08T11:00:00"), amount: 0, settled: false },
    ];
    const split = splitPayouts(trips, now);
    expect(split).toEqual({ settled: pesos(120), due: pesos(85), dueTrips: 1, upcoming: pesos(60), upcomingTrips: 1 });
    expect(split.settled + split.due + split.upcoming).toBe(trips.reduce((s, t) => s + t.amount, 0));
    expect(isDueForPayout(trips[1]!.at, now)).toBe(true);
    expect(isDueForPayout(trips[2]!.at, now)).toBe(false);
  });
});
