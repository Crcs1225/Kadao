import { describe, expect, it } from "vitest";

import { certificateValid, guideCertified, guideListable, GuideOptionUnavailableError, quoteGuide, validRates, type GuideRates } from "./guides";
import { pesos } from "./money";

const rates: GuideRates = { hourly: pesos(400), photoAddOn: pesos(250), fullDayPackage: pesos(2500) };
const cert = { number: "BOL-G2026-001", expiresOn: "2027-01-12" };

describe("guides", () => {
  it("TC-P2-01-01 only approved guides are listed, with or without a certificate", () => {
    expect(guideListable({ status: "approved" })).toBe(true);
    for (const status of ["pending", "suspended", "rejected"] as const) expect(guideListable({ status })).toBe(false);
  });

  it("TC-P2-01-02 LGU-certified only with a checked certificate, through its expiry date", () => {
    expect(certificateValid(cert, "2027-01-12")).toBe(true);
    expect(guideCertified({ status: "approved", certificate: cert }, "2027-01-12")).toBe(true);
    expect(guideCertified({ status: "approved", certificate: cert }, "2027-01-13")).toBe(false);
    expect(guideCertified({ status: "approved", certificate: cert, certificateUnchecked: true }, "2027-01-12")).toBe(false);
    expect(guideCertified({ status: "approved", certificate: null }, "2027-01-12")).toBe(false);
    expect(guideCertified({ status: "suspended", certificate: cert }, "2027-01-12")).toBe(false);
  });

  it("TC-P2-02-02 a bundled price is one line; hourly with the photographer is two", () => {
    expect(quoteGuide(rates, { kind: "fullDay" })).toEqual({ lines: [{ label: "Full-day package (photos included)", amount: pesos(2500) }], total: pesos(2500) });
    const q = quoteGuide(rates, { kind: "hourly", hours: 3, photoAddOn: true });
    expect(q.lines).toHaveLength(2);
    expect(q.total).toBe(pesos(1450));
    expect(quoteGuide(rates, { kind: "hourly", hours: 3, photoAddOn: false }).lines).toHaveLength(1);
  });

  it("refuses options the guide does not offer and impossible hours", () => {
    expect(() => quoteGuide({ ...rates, fullDayPackage: null }, { kind: "fullDay" })).toThrow(GuideOptionUnavailableError);
    expect(() => quoteGuide({ ...rates, photoAddOn: null }, { kind: "hourly", hours: 2, photoAddOn: true })).toThrow(GuideOptionUnavailableError);
    expect(() => quoteGuide(rates, { kind: "hourly", hours: 0, photoAddOn: false })).toThrow(/invalid_hours/);
    expect(() => quoteGuide(rates, { kind: "hourly", hours: 2.5, photoAddOn: false })).toThrow(/invalid_hours/);
  });

  it("rates are positive whole centavos under the bound", () => {
    expect(validRates(rates)).toBe(true);
    expect(validRates({ ...rates, hourly: 0 })).toBe(false);
    expect(validRates({ ...rates, photoAddOn: 10.5 })).toBe(false);
    expect(validRates({ ...rates, fullDayPackage: null, photoAddOn: null })).toBe(true);
  });
});
