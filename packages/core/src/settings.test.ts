import { describe, expect, it } from "vitest";

import { BOLINAO_PILOT, FEE_SETTINGS, feeProblems, OPS_SETTINGS, opsSettingProblem, pesos } from "./index";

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
});
