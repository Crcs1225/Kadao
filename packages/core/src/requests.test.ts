import { describe, expect, it } from "vitest";

import { answerBy, closedNote } from "./requests";

const HOUR = 3_600_000;

describe("answering a request", () => {
  it("leaves a day, or until the booking starts if that is sooner", () => {
    expect(answerBy(0, 100 * HOUR)).toBe(24 * HOUR);
    expect(answerBy(0, 5 * HOUR)).toBe(5 * HOUR);
  });

  it("tells the customer who ended it and why", () => {
    expect(closedNote({ by: "partner", reason: "I am sick." }, "Aling Nena")).toBe("Aling Nena cancelled: I am sick.");
    expect(closedNote({ by: "no_answer" }, "Test Cove")).toMatch(/did not answer in time/);
  });
});
