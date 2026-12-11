import { describe, expect, it } from "vitest";

import { BOLINAO_PILOT, DEFAULT_RATE_CARD, FEE_SETTINGS, feeProblems, gatewayCost, OPS_SETTINGS, opsSettingProblem, pesos, quoteCharter } from "./index";

describe("settings managed in the app", () => {
  it("every operations setting has a pilot value inside its own limits", () => {
    for (const s of OPS_SETTINGS) {
      const value = (BOLINAO_PILOT[s.group] as unknown as Record<string, number | string>)[s.key];
      expect(value, `${s.group}.${s.key}`).toBeDefined();
      expect(opsSettingProblem(s, value!), `${s.group}.${s.key}`).toBeNull();
    }
  });

  it("refuses values out of range, fractions and bad times", () => {
    const rounds = OPS_SETTINGS.find((s) => s.key === "maxOfferRounds")!;
    expect(opsSettingProblem(rounds, 0)).not.toBeNull();
    expect(opsSettingProblem(rounds, 1.5)).not.toBeNull();
    const cutoff = OPS_SETTINGS.find((s) => s.key === "cutoffTime")!;
    expect(opsSettingProblem(cutoff, "25:00")).not.toBeNull();
    const overtime = OPS_SETTINGS.find((s) => s.key === "overtimePerHour")!;
    expect(opsSettingProblem(overtime, pesos(1000))).toBeNull();
    expect(opsSettingProblem(overtime, pesos(1001))).not.toBeNull();
  });

  it("Kadao fees: every service has one, and the driver's share never exceeds the ride fee", () => {
    const fees = Object.fromEntries(FEE_SETTINGS.map((f) => [f.key, BOLINAO_PILOT.fees[f.key]])) as Parameters<typeof feeProblems>[0];
    expect(feeProblems(fees)).toEqual({});
    expect(feeProblems({ ...fees, driverShareOfBookingFee: pesos(11) })).toHaveProperty("driverShareOfBookingFee");
    expect(feeProblems({ ...fees, stayFee: pesos(501) })).toHaveProperty("stayFee");
  });

  it("Kadao never earns less than the payment gateway keeps", () => {
    const base = Object.fromEntries(FEE_SETTINGS.map((f) => [f.key, BOLINAO_PILOT.fees[f.key]])) as Parameters<typeof feeProblems>[0];
    // A gateway at 2.5% + ₱2: Kadao's ₱5 of the ride fee covers the fixed part, the commission must cover the percent.
    const gateway = { ...base, gatewayFeeBps: 250, gatewayFixedFee: pesos(2) };
    expect(feeProblems(gateway)).toHaveProperty("rideCommissionBps");
    // Stays, pre-orders and events pass the deposit or meals through, so their fee needs a percent too (2026-12-11).
    const ok = { ...gateway, rideCommissionBps: 300, stayFeeBps: 400, restaurantOrderFeeBps: 400, eventFeeBps: 400 };
    expect(feeProblems(ok)).toEqual({});
    expect(feeProblems({ ...ok, driverShareOfBookingFee: pesos(8) })).toHaveProperty("driverShareOfBookingFee");
    expect(feeProblems({ ...ok, guideFee: pesos(2) })).toHaveProperty("guideFee");
    expect(feeProblems({ ...ok, stayFeeBps: 0 })).toHaveProperty("stayFeeBps");
    expect(feeProblems({ ...ok, rideCommissionBps: 3001 })).toHaveProperty("rideCommissionBps");
    // Any ride, short or a whole day: Kadao's share covers the gateway on everything the tourist paid.
    for (const [trip, km] of [["one_way", 0.5], ["one_way", 37], ["two_way", 12], ["whole_day", 0]] as const) {
      const q = quoteCharter(DEFAULT_RATE_CARD, "tricycle", trip, km, ok);
      expect(q.platformShare, `${trip} ${km} km`).toBeGreaterThanOrEqual(gatewayCost(q.total, ok));
      expect(q.driverShare + q.platformShare).toBe(q.total);
    }
  });
});
