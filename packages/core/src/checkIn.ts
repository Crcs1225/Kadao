/**
 * Check-in QR (decided 2026-12-20): the tourist shows a QR on a stay, food order or guided tour, and the partner scans
 * it when the tourist arrives. The scan is the only proof the tourist was there: no typed code. A partner cannot
 * complete the booking (and release the money) without it, except for bookings from before the QR existed and for
 * delivery orders (the rider hands them over, not the restaurant). Rides keep their trip QR (tripRun.ts).
 */
export type CheckInKind = "stay" | "food" | "tour";

export const CHECK_IN_KINDS: readonly CheckInKind[] = ["stay", "food", "tour"];

/** Bookings for this local date or later need a scan; older ones were made before the check-in QR. */
export const CHECK_IN_QR_FROM = "2026-12-21";

/** Characters of a check-in token: random and long, so it cannot be guessed or read off a partner screen. */
export const CHECK_IN_TOKEN_LENGTH = 32;

const TAG = "KADAO-CHECKIN";

export const checkInQrText = (kind: CheckInKind, token: string) => `${TAG}:${kind}:${token}`;

/** The kind and token in a scanned QR, or null when it is not a Kadao check-in QR. */
export function checkInFromQr(text: string): { kind: CheckInKind; token: string } | null {
  const match = /^KADAO-CHECKIN:(stay|food|tour):([a-f0-9]+)$/i.exec(text.trim());
  if (!match) return null;
  const token = match[2]!.toLowerCase();
  return token.length === CHECK_IN_TOKEN_LENGTH ? { kind: match[1]!.toLowerCase() as CheckInKind, token } : null;
}

/** Whether a booking for `serviceDate` (YYYY-MM-DD) needs a check-in scan before it can be completed. */
export const needsCheckInScan = (serviceDate: string) => serviceDate >= CHECK_IN_QR_FROM;

/**
 * Whether a stay is closed by scanning the guest's QR. Walk-in guests have no QR, and neither has a guest who never paid
 * the online deposit (`passable`): Kadao holds no money for them, so the place closes the stay with the button.
 */
export const stayNeedsScan = (s: { kadaoGuest: boolean; depositMissing: boolean; checkIn: string }) =>
  s.kadaoGuest && !s.depositMissing && needsCheckInScan(s.checkIn);

/**
 * Whether today is a day the tourist can be checked in: from the first day through the last (a stay's check-out day
 * included, for late arrivals who still come). Dates are tenant-local YYYY-MM-DD.
 */
export const canCheckInOn = (today: string, firstDay: string, lastDay: string = firstDay) => today >= firstDay && today <= lastDay;

/** A booking's facts that decide whether it can have a check-in QR. */
export type PassFacts =
  | { kind: "stay"; status: string; completed: boolean; needsPayment: boolean; paid: boolean }
  | { kind: "food"; status: string; delivery: boolean }
  | { kind: "tour"; status: string; needsPayment: boolean; paid: boolean };

/** Food orders still open: a QR can be shown (from payment) and scanned (once the restaurant accepted it). */
export const OPEN_FOOD_STATUSES = ["requested", "confirmed", "preparing", "cooking", "ready"] as const;

/** Whether a booking can have a check-in QR: confirmed and paid, not over or cancelled; deliveries have none. */
export function passable(f: PassFacts): boolean {
  if (f.kind === "stay") return f.status === "confirmed" && !f.completed && (!f.needsPayment || f.paid);
  if (f.kind === "food") return (OPEN_FOOD_STATUSES as readonly string[]).includes(f.status) && !f.delivery;
  return f.status === "accepted" && (!f.needsPayment || f.paid);
}

/** Whether the partner may scan this pass in now: food also waits until the restaurant accepted the order. */
export const scannable = (f: PassFacts) => passable(f) && !(f.kind === "food" && f.status === "requested");

/**
 * A missed closing scan (the guest left early, a dead phone) must not lock the partner's money: from the day after the
 * booking's last day, a booking that was scanned in may be finished with the button (decided 2026-12-20).
 */
export const mayFinishWithoutScan = (today: string, lastDay: string) => today > lastDay;

/** Whether the restaurant may mark a ready order served with the button: deliveries, old orders, and a missed hand-over scan. */
export const mayServeWithoutScan = (o: { fulfillment: string; date: string; checkedIn: boolean }, today: string) =>
  o.fulfillment === "delivery" || !needsCheckInScan(o.date) || (o.checkedIn && mayFinishWithoutScan(today, o.date));

/**
 * A Kadao guest's paid stay that ended (check-out day passed) but was never scanned in: the place forgot, or the guest
 * never came. An admin checks with the guest and completes it (decided 2026-12-20).
 */
export function unscannedStay(s: { status: string; kadaoGuest: boolean; paid: boolean; completed: boolean; checkedIn: boolean; checkIn: string; checkOut: string }, today: string) {
  return s.status === "confirmed" && s.kadaoGuest && s.paid && !s.completed && !s.checkedIn && needsCheckInScan(s.checkIn) && s.checkOut < today;
}

/**
 * A guided tour whose day passed but was never scanned in: the guide forgot, or one of them never came. An admin asks
 * both and closes it (decided 2026-12-23).
 */
export function unscannedTour(t: { status: string; needsPayment: boolean; paid: boolean; checkedIn: boolean; date: string }, today: string) {
  return t.status === "accepted" && (!t.needsPayment || t.paid) && !t.checkedIn && needsCheckInScan(t.date) && t.date < today;
}

/** After this many missed scans (a place's never-scanned stays, a driver's rides ended without a drop-off scan) the reminder becomes a warning. */
export const MISSED_SCAN_WARNING = 3;
