import { describe, expect, it } from "vitest";

import { guideFeeComesBack } from "./cancellation";
import { feeLoss, feeProblems, serviceFee } from "./settings";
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

describe("every Kadao fee covers the payment gateway's cost (decided 2026-12-11)", () => {
  const base = { ...OPS_DEFAULTS.fees, bookingFee: 1000, driverShareOfBookingFee: 0, tourServiceFee: 0, restaurantOrderFee: 1200, eventFee: 2000, stayFee: 3000, depositPercent: 3000 };
  it("with no gateway cost (QR payments), nothing loses money", () => {
    for (const s of ["stay", "restaurantOrder", "event", "guide"] as const) expect(feeLoss(s, base)).toBeNull();
    expect(feeProblems(base)).toEqual({});
  });

  it("a fixed gateway fee above the guide fee is refused on the guide fee", () => {
    const fees = { ...base, gatewayFixedFee: 2500 };
    expect(feeLoss("guide", fees)).toMatchObject({ fee: 2000, cost: 2500 });
    expect(feeProblems(fees).guideFee).toMatch(/does not cover the gateway/);
  });

  it("a percent gateway fee needs a percent Kadao fee on stays", () => {
    const fees = { ...base, gatewayFeeBps: 250, rideCommissionBps: 250, bookingFee: 5000 };
    expect(feeProblems(fees).stayFeeBps).toMatch(/does not cover the gateway/);
    expect(feeProblems({ ...fees, stayFeeBps: 500, restaurantOrderFeeBps: 500, eventFeeBps: 500, guideFeeBps: 0 })).toEqual({});
  });
});
