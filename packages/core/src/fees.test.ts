import { describe, expect, it } from "vitest";

import { guideFeeComesBack } from "./cancellation";
import { serviceFee } from "./settings";
import { OPS_DEFAULTS } from "./tenant";

const fees = { ...OPS_DEFAULTS.fees, stayFee: 3000, restaurantOrderFee: 1200, eventFee: 2000 };

describe("Kadao's fee: the higher of the flat fee and a percent (decided 2026-12-11)", () => {
  it("with no percent set, it is the flat fee", () => {
    expect(serviceFee("stay", fees, 500_000)).toBe(3000);
    expect(serviceFee("guide", fees, 150_000)).toBe(OPS_DEFAULTS.fees.guideFee);
  });

  it("the percent wins when it is higher, rounded up to the centavo", () => {
    expect(serviceFee("stay", { ...fees, stayFeeBps: 250 }, 500_000)).toBe(12_500);
    expect(serviceFee("restaurantOrder", { ...fees, restaurantOrderFeeBps: 333 }, 10_001)).toBe(1200);
    expect(serviceFee("event", { ...fees, eventFeeBps: 333 }, 1_000_001)).toBe(33_301);
  });

  it("nothing booked, no fee", () => {
    expect(serviceFee("event", fees, 0)).toBe(0);
  });
});

describe("the guide fee comes back when cancelled 24 hours or more before the tour", () => {
  const start = Date.parse("2027-01-10T09:00:00+08:00");
  it("exactly 24 hours before: back", () => expect(guideFeeComesBack(start, start - 24 * 3_600_000)).toBe(true));
  it("a minute later: kept", () => expect(guideFeeComesBack(start, start - 24 * 3_600_000 + 60_000)).toBe(false));
});
