import { describe, expect, it } from "vitest";

import { bugReportProblems, isBugClosed, MAX_BUG_SCREENSHOTS } from "./bugReports";
import { describeError } from "./errors";

const REPORT = { whatHappened: "The map stays white", steps: "Open Book, tap the map", expected: "A map", phoneModel: "Vivo Y17s", appVersion: "", screenshots: 0 };

describe("bug reports", () => {
  it("accepts a full report, without an app version for the website", () => {
    expect(bugReportProblems(REPORT)).toEqual([]);
    expect(bugReportProblems({ ...REPORT, screenshots: MAX_BUG_SCREENSHOTS })).toEqual([]);
  });
  it("names every field that is empty, too long or too many", () => {
    expect(bugReportProblems({ ...REPORT, whatHappened: "   ", appVersion: "1".repeat(41), screenshots: MAX_BUG_SCREENSHOTS + 1 })).toEqual(["whatHappened", "appVersion", "screenshots"]);
  });
  it("has a sentence for every field", () => {
    for (const field of ["whatHappened", "steps", "expected", "phoneModel", "appVersion", "screenshots"]) {
      expect(describeError({ code: "invalid_details", fields: [field] })).not.toBe(describeError({ code: "invalid_details" }));
    }
  });
  it("closes on Fixed and Won't fix only", () => {
    expect(["new", "checking", "fixed", "wont_fix"].map((s) => isBugClosed(s as "new"))).toEqual([false, false, true, true]);
  });
});
