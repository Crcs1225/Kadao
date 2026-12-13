import { CHARTER_DUE_MS } from "./charterDispatch";

/**
 * Running a trip where there is no signal: the phone keeps the trip and the steps the driver took, shows the trip as
 * if they were saved, and sends them later. The server still decides (tripSync.ts).
 */
export type TripStep = { kind: "start"; bookingId: string; tripCode: string } | { kind: "end"; bookingId: string; cashShown: number };

const CHECKS = 64;
export const normalTripCode = (code: string) => code.trim().toUpperCase();

/** What the passenger's trip QR holds: the trip code with a Kadao tag, so other QR codes are not mistaken for one. */
export const tripQrText = (code: string) => `KADAO-TRIP:${normalTripCode(code)}`;

/**
 * The trip code in a scanned QR, or null when it is not a Kadao trip QR. A plain trip code (for example from a printed
 * slip) is accepted too. The server still checks the code against the booking.
 */
export function tripCodeFromQr(text: string): string | null {
  const raw = text.trim();
  const tagged = /^KADAO-TRIP:(.+)$/i.exec(raw);
  const code = normalTripCode(tagged ? tagged[1]! : raw);
  return code.length <= 32 && /^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(code) ? code : null;
}

/**
 * A small number the driver's phone gets instead of the passenger's code. It catches a mistyped code without signal
 * (63 of 64), and still fits thousands of codes, so it does not tell the driver the real one.
 */
export function tripCodeCheck(bookingId: string, tripCode: string): number {
  let h = 0x811c9dc5;
  for (const c of `${bookingId}:${normalTripCode(tripCode)}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return (h ^ (h >>> 13)) >>> 0 & (CHECKS - 1);
}

/** The trips as they are once the waiting steps are saved: a started one is under way, an ended one is gone. */
export function afterSteps<T extends { bookingId: string; status: string }>(trips: readonly T[], steps: readonly { kind: string; bookingId: string | null }[]): T[] {
  const did = (kind: string, t: T) => steps.some((s) => s.kind === kind && s.bookingId === t.bookingId);
  return trips.filter((t) => !did("end", t)).map((t) => (t.status === "accepted" && did("start", t) ? { ...t, status: "in_progress" } : t));
}

/** The trip to serve now, by the server's rule: the one under way, else the earliest that is due (an hour before pickup). */
export function currentTrip<T extends { status: string }>(trips: readonly T[], pickupAt: (t: T) => number | null, now: number): T | null {
  const due = trips.filter((t) => (pickupAt(t) ?? 0) - now <= CHARTER_DUE_MS).sort((a, z) => (pickupAt(a) ?? 0) - (pickupAt(z) ?? 0));
  return trips.find((t) => t.status === "in_progress") ?? due[0] ?? null;
}
