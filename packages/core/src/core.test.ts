import { describe, expect, it } from "vitest";
import {
  BOLINAO_PILOT,
  append,
  balance,
  can,
  checkIn,
  decline,
  emptyQueue,
  fareTableInForce,
  nextCandidate,
  overtimeCharge,
  pesos,
  quoteRide,
  rankResorts,
  remainingSkips,
  verificationTier,
  type FareTableVersion,
} from "./index";

const tables: FareTableVersion[] = [
  { version: 1, tenantId: "bolinao", effectiveFrom: "2026-01-01", lguApprovalRef: "ORD-1", entries: [{ destinationId: "falls", destinationName: "Bolinao Falls", fare: pesos(40) }] },
  { version: 2, tenantId: "bolinao", effectiveFrom: "2026-12-01", lguApprovalRef: "ORD-2", entries: [{ destinationId: "falls", destinationName: "Bolinao Falls", fare: pesos(50) }] },
  { version: 3, tenantId: "bolinao", effectiveFrom: "2026-12-01", lguApprovalRef: null, entries: [] },
];

describe("pricing", () => {
  it("uses the LGU-approved fare table in force on the trip date", () => {
    expect(fareTableInForce(tables, "2026-11-30")?.version).toBe(1);
    expect(fareTableInForce(tables, "2026-12-05")?.version).toBe(2);
  });

  it("quotes TODA fare + flat booking fee with the ₱5/₱5 split", () => {
    const q = quoteRide(tables[1]!, "falls", BOLINAO_PILOT);
    expect(q.total).toBe(pesos(60));
    expect(q.split).toEqual({ driver: pesos(55), platform: pesos(5) });
    expect(q.deposit).toBe(0);
  });

  it("adds a 30% deposit on advance bookings", () => {
    expect(quoteRide(tables[1]!, "falls", BOLINAO_PILOT, { advance: true }).deposit).toBe(pesos(18));
  });

  it("charges overtime per started hour", () => {
    expect(overtimeCharge(0, BOLINAO_PILOT)).toBe(0);
    expect(overtimeCharge(61, BOLINAO_PILOT, pesos(50))).toBe(pesos(250));
  });
});

describe("rotation queue", () => {
  it("offers to the next driver in line and keeps place while free skips remain", () => {
    let q = ["a", "b", "c"].reduce(checkIn, emptyQueue("ride"));
    expect(nextCandidate(q)).toBe("a");
    expect(nextCandidate(q, new Set(["a"]))).toBe("b");

    q = decline(q, "a", 1);
    expect(q.line).toEqual(["a", "b", "c"]);
    expect(remainingSkips(q, "a", 1)).toBe(0);

    q = decline(q, "a", 1);
    expect(q.line).toEqual(["b", "c", "a"]);
  });
});

describe("resorts", () => {
  it("assigns verification tiers and ranks verified first", () => {
    expect(verificationTier(null, "2026-11-28")).toBe("unverified");
    expect(verificationTier({ status: "on_file", expiresOn: "2026-01-01" }, "2026-11-28")).toBe("pending");
    expect(verificationTier({ status: "on_file", expiresOn: "2027-01-01" }, "2026-11-28")).toBe("verified");

    const ranked = rankResorts([
      { id: "x", tier: "pending" as const, rating: 5 },
      { id: "y", tier: "verified" as const, rating: 4 },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["y", "x"]);
  });
});

describe("credit ledger", () => {
  it("tracks balance and refuses overdrafts", () => {
    const l = append([], { kind: "credit_cancellation", amount: pesos(10), bookingId: "b1", at: "t" });
    expect(balance(l)).toBe(pesos(10));
    expect(() => append(l, { kind: "debit_checkout", amount: pesos(20), bookingId: "b2", at: "t" })).toThrow();
  });
});

describe("roles", () => {
  it("keeps LGU viewers read-only", () => {
    expect(can("lgu_viewer", "fares:edit")).toBe(false);
    expect(can("admin", "fares:edit")).toBe(true);
    expect(can("toda_dispatcher", "offer:respond_for_driver")).toBe(true);
  });
});

describe("permit notices and room calendar", () => {
  it("TC-P1-13-05 reminds 30, 7 and 1 days before expiry, then says it expired", async () => {
    const { permitNoticeDue } = await import("./resort");
    expect(permitNoticeDue("2027-06-01", "2027-05-02")).toBe(30);
    expect(permitNoticeDue("2027-06-01", "2027-05-25")).toBe(7);
    expect(permitNoticeDue("2027-06-01", "2027-05-31")).toBe(1);
    expect(permitNoticeDue("2027-06-01", "2027-06-01")).toBeNull();
    expect(permitNoticeDue("2027-06-01", "2027-06-02")).toBe("expired");
    expect(permitNoticeDue("2027-06-01", "2027-05-20")).toBeNull();
  });

  it("closes only units that are not booked", async () => {
    const { canCloseUnits, freeUnits } = await import("./resort");
    expect(freeUnits(3, 1, 1)).toBe(1);
    expect(freeUnits(2, 2, 1)).toBe(0);
    expect(canCloseUnits([{ units: 3, booked: 1, closed: 0 }, { units: 3, booked: 2, closed: 0 }], 1)).toBe(true);
    expect(canCloseUnits([{ units: 3, booked: 1, closed: 0 }, { units: 3, booked: 2, closed: 0 }], 2)).toBe(false);
    expect(canCloseUnits([{ units: 3, booked: 0, closed: 0 }], 0)).toBe(false);
  });
});
