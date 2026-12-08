import { describe, expect, it } from "vitest";

import { pesos } from "./money";
import { saleState, salesByDay, summarizeSales, type SaleInput } from "./sales";

// A ₱50 ride with a ₱10 booking fee: ₱5 of the fee goes to the driver, ₱5 to Kadao.
const ride = (over: Partial<SaleInput> = {}): SaleInput => ({
  date: "2026-12-01", kind: "ride", status: "completed",
  bookingFee: pesos(10), fare: pesos(50), driverShare: pesos(55), platformShare: pesos(5), overtime: 0,
  payment: { method: "gcash", amount: pesos(10), creditApplied: 0 },
  ...over,
});
// A ₱500 tour with a ₱50 service fee that is all Kadao's.
const tour = (over: Partial<SaleInput> = {}): SaleInput => ({
  date: "2026-12-01", kind: "tour", status: "completed",
  bookingFee: pesos(50), fare: pesos(500), driverShare: pesos(500), platformShare: pesos(50), overtime: pesos(100),
  payment: { method: "maya", amount: pesos(50), creditApplied: 0 },
  ...over,
});

describe("sales", () => {
  it("classifies a paid booking by how its fee ended", () => {
    expect(saleState(ride({ payment: null, status: "pending_payment" }))).toBe("unpaid");
    expect(saleState(ride({ status: "accepted" }))).toBe("pending");
    expect(saleState(ride())).toBe("earned");
    expect(saleState(ride({ status: "no_show" }))).toBe("earned");
    expect(saleState(ride({ status: "cancelled" }))).toBe("refunded");
    expect(saleState(ride({ status: "cancelled", payment: { method: "resort", amount: pesos(10), creditApplied: 0 } }))).toBe("unpaid");
  });

  it("splits earned fees between Kadao and drivers and never counts cash fares as revenue", () => {
    const t = summarizeSales([ride(), tour()]);
    expect(t.feesCharged).toBe(pesos(60));
    expect(t.netFees).toBe(pesos(60));
    expect(t.platformRevenue).toBe(pesos(55));
    expect(t.driverFeeShare).toBe(pesos(5));
    expect(t.cashToDrivers).toBe(pesos(50 + 500 + 100));
    expect(t.collectedOnline).toBe(pesos(60));
    expect(t.byKind.tour).toEqual({ bookings: 1, netFees: pesos(50), platformRevenue: pesos(50) });
  });

  it("refunds cancelled fees, ignores cancelled resort pick-ups (never billed) and does not earn open trips", () => {
    const t = summarizeSales([
      ride({ status: "cancelled" }),
      ride({ status: "cancelled", payment: { method: "resort", amount: pesos(10), creditApplied: 0 } }),
      ride({ status: "offering" }),
      ride({ payment: null, status: "pending_payment" }),
    ]);
    expect(t.paidBookings).toBe(2);
    expect(t.feesCharged).toBe(pesos(20));
    expect(t.refunded).toBe(pesos(10));
    expect(t.netFees).toBe(pesos(10));
    expect(t.pendingFees).toBe(pesos(10));
    expect(t.platformRevenue).toBe(0);
    expect(t.driverFeeShare).toBe(0);
    expect(t.cashToDrivers).toBe(0);
    expect(t.byState).toEqual({ pending: 1, earned: 0, refunded: 1 });
  });

  it("counts credit used separately from new money, including credit-only payments", () => {
    const t = summarizeSales([
      ride({ payment: { method: "gcash", amount: pesos(4), creditApplied: pesos(6) } }),
      ride({ payment: { method: "credit", amount: 0, creditApplied: pesos(10) } }),
    ]);
    expect(t.feesCharged).toBe(pesos(20));
    expect(t.collectedOnline).toBe(pesos(4));
    expect(t.paidWithCredit).toBe(pesos(16));
    expect(t.byMethod).toEqual({ gcash: pesos(4), maya: 0, credit: pesos(16), resort: 0 });
  });

  it("groups net fees and revenue per day and ignores dates outside the range", () => {
    const days = salesByDay([ride(), ride({ date: "2026-12-02", status: "cancelled" }), ride({ date: "2026-11-01" })], ["2026-12-01", "2026-12-02"]);
    expect(days).toEqual([
      { date: "2026-12-01", netFees: pesos(10), platformRevenue: pesos(5), bookings: 1 },
      { date: "2026-12-02", netFees: 0, platformRevenue: 0, bookings: 1 },
    ]);
  });

  it("a prepaid charter pays the driver from Kadao, and a late cancellation keeps the driver's and Kadao's part", () => {
    const charter = ride({ fare: pesos(170), bookingFee: pesos(10), prepaid: true, driverShare: pesos(175), platformShare: pesos(5), payment: { method: "gcash", amount: pesos(180), creditApplied: 0 } });
    const done = summarizeSales([charter]);
    expect(done).toMatchObject({ driverFeeShare: pesos(175), cashToDrivers: 0, platformRevenue: pesos(5) });
    const late = summarizeSales([{ ...charter, status: "cancelled", lateCancel: { driverFee: pesos(85), kadaoKeeps: pesos(10) } }]);
    expect(late).toMatchObject({ refunded: pesos(85), netFees: pesos(95), driverFeeShare: pesos(85), platformRevenue: pesos(10) });
  });
});
