import { describe, expect, it } from "vitest";

import { countOf, dayRange, dayText } from "./dayText";

describe("dayText", () => {
  it("writes days the way people read them", () => {
    expect(dayText("2026-12-06")).toBe("Dec 6");
    expect(dayText("2026-12-06", true)).toBe("Dec 6, 2026");
    expect(dayText("soon")).toBe("soon");
  });
  it("shortens a range inside one month", () => {
    expect(dayRange("2026-12-16", "2026-12-18")).toBe("Dec 16 to 18");
    expect(dayRange("2026-12-30", "2027-01-02")).toBe("Dec 30 to Jan 2");
  });
  it("counts one and many", () => {
    expect(countOf(1, "guest")).toBe("1 guest");
    expect(countOf(3, "dish", "dishes")).toBe("3 dishes");
  });
});
