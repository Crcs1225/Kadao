import { describe, expect, it } from "vitest";

import { areaLabel, fieldLabel, noteText, shortValue, valueText } from "./record-words";

describe("record words", () => {
  it("names tables and fields in words", () => {
    expect(areaLabel("manualPayments")).toBe("QR payments");
    expect(areaLabel("somethingNew")).toBe("Something new");
    expect(fieldLabel("resortId")).toBe("Resort");
    expect(fieldLabel("payoutAccount")).toBe("Payout account");
    expect(fieldLabel("_creationTime")).toBe("Created");
  });

  it("shows pesos, dates and yes or no, never centavos or timestamps", () => {
    expect(valueText("nightlyRate", 150000)).toBe("₱1,500.00");
    expect(valueText("fareTableVersion", 3)).toBe("3");
    expect(valueText("ratingCount", 12)).toBe("12");
    expect(valueText("checkIn", "2026-12-24")).toBe("Dec 24, 2026");
    expect(valueText("paid", false)).toBe("No");
    expect(valueText("status", "pending_payment")).toBe("Pending payment");
    expect(valueText("quote", { fare: 5000, prepaid: true })).toBe("Fare: ₱50.00 · Prepaid: Yes");
    expect(shortValue("driverId", "jd7f3k2m9x8c5v1b6n4a0s7d3f2g5h8j")).toBe("jd7f3k…");
  });

  it("puts dates in an activity note in words", () => {
    expect(noteText("from 2026-12-24, ref Launch")).toBe("from Dec 24, 2026, ref Launch");
    expect(noteText("pending -> approved")).toBe("pending → approved");
  });
});
