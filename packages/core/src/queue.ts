/**
 * Rotation queue for affiliated drivers at a terminal.
 * Offers go to the next driver in turn, never to whoever is nearest or fastest.
 * Rides, tours/arkila and advance bookings each keep their own rotation.
 */
export type Rotation = "ride" | "tour" | "advance";

export interface QueueState {
  rotation: Rotation;
  /** Driver ids in line order; index 0 is next. */
  line: string[];
  /** Free skips used today, by driver id. */
  skipsUsed: Record<string, number>;
}

export const emptyQueue = (rotation: Rotation): QueueState => ({ rotation, line: [], skipsUsed: {} });

/** QR check-in at the terminal (or by a TODA dispatcher): joins the back of the line. */
export function checkIn(q: QueueState, driverId: string): QueueState {
  if (q.line.includes(driverId)) return q;
  return { ...q, line: [...q.line, driverId] };
}

export function leave(q: QueueState, driverId: string): QueueState {
  return { ...q, line: q.line.filter((id) => id !== driverId) };
}

/** The driver who gets the next offer, skipping anyone who already passed on this booking. */
export function nextCandidate(q: QueueState, alreadyOffered: ReadonlySet<string> = new Set()): string | undefined {
  return q.line.find((id) => !alreadyOffered.has(id));
}

/** Accepting takes the driver off the line; they check in again after the trip. */
export function accept(q: QueueState, driverId: string): QueueState {
  return leave(q, driverId);
}

/**
 * Decline or timeout. A driver with free skips left keeps their place;
 * otherwise they go to the back of the line.
 */
export function decline(q: QueueState, driverId: string, freeSkipsPerDay: number): QueueState {
  const used = q.skipsUsed[driverId] ?? 0;
  if (used < freeSkipsPerDay) {
    return { ...q, skipsUsed: { ...q.skipsUsed, [driverId]: used + 1 } };
  }
  return { ...q, line: [...q.line.filter((id) => id !== driverId), driverId] };
}

export const remainingSkips = (q: QueueState, driverId: string, freeSkipsPerDay: number): number =>
  Math.max(0, freeSkipsPerDay - (q.skipsUsed[driverId] ?? 0));

/**
 * P1-10: a driver who cancels an accepted trip this many times within the window is flagged for
 * the admin (TC-P1-10-03). Pilot default; to confirm with TODA.
 */
export const DRIVER_CANCEL_ALERT = { cancels: 3, days: 7 } as const;

/** True when the driver's cancels in the window reach the alert threshold. */
export const driverCancelsNeedReview = (cancelsInWindow: number): boolean => cancelsInWindow >= DRIVER_CANCEL_ALERT.cancels;

/** Daily reset of free skips. */
export const resetSkips = (q: QueueState): QueueState => ({ ...q, skipsUsed: {} });
