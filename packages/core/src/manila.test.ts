import { describe, expect, it } from "vitest";

import { addDays, clockLabel, manilaAt, manilaDate, manilaHour } from "./manila";

describe("Manila time (whatever the device's time zone)", () => {
  // 2026-11-30 23:30 in Manila
  const lateNight = Date.UTC(2026, 10, 30, 15, 30);

  it("uses the Manila day and hour, not UTC", () => {
    expect([manilaDate(lateNight), manilaHour(lateNight)]).toEqual(["2026-11-30", 23]);
    expect([manilaDate(lateNight + 3_600_000), manilaHour(lateNight + 3_600_000)]).toEqual(["2026-12-01", 0]);
  });

  it("finds an hour on a later day", () => {
    expect(new Date(manilaAt(1, 9, lateNight)).toISOString()).toBe("2026-12-01T01:00:00.000Z");
    expect(manilaDate(manilaAt(0, 0, lateNight))).toBe("2026-11-30");
  });

  it("counts days over month ends and says times as people do", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(["00:05", "12:00", "18:30"].map(clockLabel)).toEqual(["12:05 AM", "12:00 PM", "6:30 PM"]);
  });
});
