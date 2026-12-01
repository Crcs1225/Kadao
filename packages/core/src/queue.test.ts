import { describe, expect, it } from "vitest";

import { BOLINAO_PILOT, checkIn, decline, driverCancelsNeedReview, driverLateAt, emptyQueue } from "./index";

describe("P1-10 queue rules", () => {
  it("a late driver can be given up 15 + 10 minutes after assignment, or after a later scheduled pickup", () => {
    const q = BOLINAO_PILOT.queue;
    expect(driverLateAt({ assignedAt: 0 }, q)).toBe(25 * 60_000);
    expect(driverLateAt({ assignedAt: 0, pickupAt: 60 * 60_000 }, q)).toBe(85 * 60_000);
  });

  it("a decline from a driver who already left the line does not put them back", () => {
    const q = checkIn(emptyQueue("ride"), "a");
    expect(decline(q, "b", 0).line).toEqual(["a"]);
  });

  it("the 3rd strike in the window needs a review", () => {
    expect(driverCancelsNeedReview(2, 3)).toBe(false);
    expect(driverCancelsNeedReview(3, 3)).toBe(true);
  });
});
