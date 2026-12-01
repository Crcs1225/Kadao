import { describe, expect, it } from "vitest";

import { formatOpeningHours, openAt, openingHoursValid, weekdayOf } from "./restaurants";

const hours = { open: "11:00", close: "20:00", closedDays: [1] };

describe("opening hours", () => {
  it("accepts order times only inside the window on an open day", () => {
    expect(weekdayOf("2026-12-07")).toBe(1); // a Monday
    expect(openAt(hours, "2026-12-08", "11:00")).toBe(true);
    expect(openAt(hours, "2026-12-08", "19:59")).toBe(true);
    expect(openAt(hours, "2026-12-08", "20:00")).toBe(false);
    expect(openAt(hours, "2026-12-08", "10:59")).toBe(false);
    expect(openAt(hours, "2026-12-07", "12:00")).toBe(false);
  });

  it("checks the window and the closed days", () => {
    expect(openingHoursValid(hours)).toBe(true);
    expect(openingHoursValid({ ...hours, close: "11:00" })).toBe(false);
    expect(openingHoursValid({ ...hours, open: "9:00" })).toBe(false);
    expect(openingHoursValid({ ...hours, closedDays: [1, 1] })).toBe(false);
    expect(openingHoursValid({ ...hours, closedDays: [7] })).toBe(false);
    expect(openingHoursValid({ ...hours, closedDays: [0, 1, 2, 3, 4, 5, 6] })).toBe(false);
  });

  it("writes the hours the way tourists read them", () => {
    expect(formatOpeningHours({ open: "10:00", close: "21:00", closedDays: [] })).toBe("10:00 AM - 9:00 PM daily");
    expect(formatOpeningHours(hours)).toBe("11:00 AM - 8:00 PM, closed Mondays");
    expect(formatOpeningHours({ open: "00:30", close: "12:00", closedDays: [2, 0] })).toBe("12:30 AM - 12:00 PM, closed Sundays and Tuesdays");
  });
});
