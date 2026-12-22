import { describe, expect, it } from "vitest";

import { canCheckInOn, checkInFromQr, checkInQrText, needsCheckInScan } from "./checkIn";

const token = "0123456789abcdef0123456789abcdef";

describe("check-in QR", () => {
  it("reads back what it writes", () => {
    expect(checkInFromQr(checkInQrText("stay", token))).toEqual({ kind: "stay", token });
    expect(checkInFromQr(` ${checkInQrText("tour", token).toUpperCase()} `)).toEqual({ kind: "tour", token });
  });

  it("refuses other QR codes, short tokens and unknown kinds", () => {
    expect(checkInFromQr("KADAO-TRIP:ABC-123")).toBeNull();
    expect(checkInFromQr(`KADAO-CHECKIN:food:${token.slice(1)}`)).toBeNull();
    expect(checkInFromQr(`KADAO-CHECKIN:ride:${token}`)).toBeNull();
    expect(checkInFromQr(token)).toBeNull();
  });

  it("needs a scan only for bookings from the launch day on", () => {
    expect(needsCheckInScan("2026-12-20")).toBe(false);
    expect(needsCheckInScan("2026-12-21")).toBe(true);
  });

  it("checks in only between the first and last day", () => {
    expect(canCheckInOn("2026-12-22", "2026-12-22", "2026-12-24")).toBe(true);
    expect(canCheckInOn("2026-12-24", "2026-12-22", "2026-12-24")).toBe(true);
    expect(canCheckInOn("2026-12-21", "2026-12-22", "2026-12-24")).toBe(false);
    expect(canCheckInOn("2026-12-23", "2026-12-22")).toBe(false);
  });
});

describe("check-in rules", () => {
  it("only confirmed, paid, open bookings get a QR; food is scanned only once accepted", async () => {
    const { passable, scannable } = await import("./checkIn");
    expect(passable({ kind: "stay", status: "confirmed", completed: false, needsPayment: true, paid: false })).toBe(false);
    expect(passable({ kind: "stay", status: "confirmed", completed: false, needsPayment: true, paid: true })).toBe(true);
    expect(passable({ kind: "stay", status: "confirmed", completed: true, needsPayment: false, paid: false })).toBe(false);
    expect(passable({ kind: "food", status: "requested", delivery: false })).toBe(true);
    expect(scannable({ kind: "food", status: "requested", delivery: false })).toBe(false);
    expect(scannable({ kind: "food", status: "ready", delivery: false })).toBe(true);
    expect(passable({ kind: "food", status: "ready", delivery: true })).toBe(false);
    expect(passable({ kind: "tour", status: "accepted", needsPayment: true, paid: false })).toBe(false);
  });

  it("the button finishes without a scan only from the day after; a never-scanned stay is one that ended", async () => {
    const { mayFinishWithoutScan, unscannedStay } = await import("./checkIn");
    expect(mayFinishWithoutScan("2026-12-24", "2026-12-24")).toBe(false);
    expect(mayFinishWithoutScan("2026-12-25", "2026-12-24")).toBe(true);
    const stay = { status: "confirmed", kadaoGuest: true, paid: true, completed: false, checkedIn: false, checkIn: "2026-12-22", checkOut: "2026-12-24" };
    expect(unscannedStay(stay, "2026-12-24")).toBe(false);
    expect(unscannedStay(stay, "2026-12-25")).toBe(true);
    expect(unscannedStay({ ...stay, checkedIn: true }, "2026-12-25")).toBe(false);
    expect(unscannedStay({ ...stay, checkIn: "2026-12-19", checkOut: "2026-12-20" }, "2026-12-25")).toBe(false);
  });
});
