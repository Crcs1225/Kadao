import { describe, expect, it } from "vitest";

import { afterSteps, currentTrip, tripCodeCheck, tripCodeFromQr, tripFromQr, tripQrText } from "./tripRun";

const HOUR = 3_600_000;

describe("running a trip without signal", () => {
  it("catches almost every wrong code and never points to one code", () => {
    const right = tripCodeCheck("b1", " bln-7k2q ");
    expect(right).toBe(tripCodeCheck("b1", "BLN-7K2Q"));
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const codes = [...letters].flatMap((a) => [...letters].map((b) => `BLN-7K${a}${b}`));
    const same = codes.filter((c) => tripCodeCheck("b1", c) === right).length;
    // About 1 in 64 of 1,024 codes.
    expect(same).toBeGreaterThan(4);
    expect(same).toBeLessThan(40);
    // One wrong letter is the usual mistake.
    const typos = [...letters].map((x) => `BLN-7K2${x}`).filter((c) => c !== "BLN-7K2Q");
    expect(typos.filter((c) => tripCodeCheck("b1", c) === right).length).toBeLessThanOrEqual(2);
  });

  it("shows the trip as if the waiting steps were saved", () => {
    const trips = [{ bookingId: "a", status: "accepted" }, { bookingId: "b", status: "accepted" }];
    expect(afterSteps(trips, [{ kind: "start", bookingId: "a" }])).toEqual([{ bookingId: "a", status: "in_progress" }, trips[1]]);
    expect(afterSteps(trips, [{ kind: "start", bookingId: "a" }, { kind: "end", bookingId: "a" }, { kind: "sos", bookingId: "b" }])).toEqual([trips[1]]);
  });

  it("finds the trip to serve: under way first, then the earliest due", () => {
    const at = (t: { pickupAt: number | null }) => t.pickupAt;
    const later = { status: "accepted", pickupAt: 5 * HOUR };
    const soon = { status: "accepted", pickupAt: 2 * HOUR };
    expect(currentTrip([later, soon], at, 0)).toBeNull();
    expect(currentTrip([later, soon], at, 1.2 * HOUR)).toBe(soon);
    expect(currentTrip([{ status: "accepted", pickupAt: null }], at, 0)).not.toBeNull();
    const running = { status: "in_progress", pickupAt: 5 * HOUR };
    expect(currentTrip([soon, running], at, 2 * HOUR)).toBe(running);
  });
});

describe("trip QR", () => {
  it("reads back the code it wrote", () => {
    expect(tripQrText(" bln-7k2q ")).toBe("KADAO-TRIP:BLN-7K2Q");
    expect(tripCodeFromQr(tripQrText("BLN-7K2Q"))).toBe("BLN-7K2Q");
    // A ride QR with its hidden secret: the code and the secret come back; a wrong-length secret is not a trip QR.
    const secret = "0123456789abcdef";
    expect(tripQrText("bln-7k2q", secret)).toBe(`KADAO-TRIP:BLN-7K2Q:${secret}`);
    expect(tripFromQr(tripQrText("BLN-7K2Q", secret))).toEqual({ code: "BLN-7K2Q", secret });
    expect(tripFromQr("BLN-7K2Q")).toEqual({ code: "BLN-7K2Q", secret: null });
    expect(tripFromQr("KADAO-TRIP:BLN-7K2Q:abc")).toBeNull();
    expect(tripCodeFromQr(tripQrText("BLN-7K2Q", secret))).toBe("BLN-7K2Q");
    expect(tripCodeFromQr("KADAO-TRIP:BLN-7K2Q-ABC")).toBe("BLN-7K2Q-ABC");
    expect(tripCodeFromQr("kadao-trip:live-demo")).toBe("LIVE-DEMO");
  });

  it("accepts a plain trip code", () => {
    expect(tripCodeFromQr(" bln-7k2q\n")).toBe("BLN-7K2Q");
  });

  it("rejects other QR codes", () => {
    for (const text of ["", "https://kadao.app", "KADAO-TRIP:", "KADAO-TRIP:hello world", "00020101021127", "BLN7K2Q"]) {
      expect(tripCodeFromQr(text)).toBeNull();
    }
  });
});
