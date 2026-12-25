import { describe, expect, it } from "vitest";

import { extrasForm, extrasRequest, extrasStep, overtimeStep, papersNotice, type ExtrasRates } from "./driverDay";

const rates: ExtrasRates = { waitingFreeMinutes: 30, waitingPerHour: 10000, overtimePerHour: 20000, extraKm: 1500, includedKm: 40 };

describe("the driver's day", () => {
  it("speaks about papers only when they expire soon or did", () => {
    const first = { paper: "license" as const, expiresOn: "2026-12-26", daysLeft: 1 };
    expect(papersNotice({ state: "missing", first: null })).toBeNull();
    expect(papersNotice({ state: "valid", first })).toBeNull();
    expect(papersNotice({ state: "expiring", first })).toEqual({ urgent: false, text: "Your driver's license expires tomorrow (Dec 26, 2026). Renew it and show it to Kadao to keep getting offers." });
    expect(papersNotice({ state: "expired", first: { ...first, daysLeft: -1 } })).toMatchObject({ urgent: true, text: expect.stringContaining("expired on Dec 26, 2026") });
  });

  it("lets the driver ask, ask again, and stop once the passenger confirmed", () => {
    const overtime = { minutesPastCutoff: 60, amount: 20000 };
    expect(overtimeStep(null, "17:00")).toEqual({ confirmed: null, waiting: null, declined: null, ask: "Add time / one more stop" });
    expect(overtimeStep({ ...overtime, status: "proposed" }, "17:00")).toMatchObject({ waiting: { title: "Waiting for the tourist to confirm ₱200.00" }, ask: "Change the request" });
    expect(overtimeStep({ ...overtime, status: "declined" }, "17:00")).toMatchObject({ declined: "The tourist declined the extra time. Finish by 17:00.", waiting: null });
    expect(overtimeStep({ ...overtime, status: "confirmed" }, "17:00")).toEqual({ confirmed: "Overtime confirmed: 60 min · ₱200.00 cash" });
    expect(extrasStep({ amount: 10000, status: "confirmed" }, "two_way")).toEqual({ confirmed: "Extras confirmed: ₱100.00 cash" });
    expect(extrasStep({ amount: 10000, status: "proposed" }, "two_way")).toMatchObject({ ask: "Change the request" });
    expect(extrasStep(null, "half_day")).toMatchObject({ ask: "Ask for overtime or extra km" });
  });

  it("asks for waiting on a two-way ride, and for overtime and km on a day tour", () => {
    expect(extrasForm("two_way", rates)).toMatchObject({ time: "Waiting past the free 30 min", timeRate: "₱100.00 per started hour", km: null });
    expect(extrasForm("whole_day", rates)).toMatchObject({ time: "Time past the package", km: { label: "Km past the included 40 km", rate: "₱15.00 per started km" } });
    expect(extrasRequest("two_way", rates, 120, "9")).toEqual({ ask: { waitingMinutes: 120, overtimeMinutes: 0, extraKm: 0 }, amount: 20000 });
    expect(extrasRequest("half_day", rates, 60, "2,5")).toEqual({ ask: { waitingMinutes: 0, overtimeMinutes: 60, extraKm: 2.5 }, amount: 24500 });
    expect(extrasRequest("half_day", rates, 0, "").amount).toBeNull();
    expect(extrasRequest("half_day", rates, 0, "abc").amount).toBeNull();
  });

  it("passes every text through the translation", () => {
    expect(papersNotice({ state: "expiring", first: { paper: "registration", expiresOn: "2026-12-30", daysLeft: 5 } }, (text) => text.toUpperCase())?.text).toMatch(/^YOUR \{PAPER\} EXPIRES/);
  });
});
