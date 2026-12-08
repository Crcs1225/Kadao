export type TripPoint = { lat: number; lng: number };

export function tripTrackingLeg(
  status: string | undefined,
  pickup: TripPoint | null | undefined,
  destination: TripPoint | null | undefined,
  driver: TripPoint | null | undefined,
  passenger: TripPoint | null,
) {
  const onTrip = status === "in_progress";
  const target = onTrip ? destination : pickup;
  const position = onTrip ? passenger ?? driver : driver;
  return {
    title: onTrip ? "Heading to your destination" : "Your driver is on the way",
    targetLabel: onTrip ? "destination" : "pickup",
    position,
    direction: position && target ? [position, target] : undefined,
  };
}


export const RIDE_LOCATION_FRESH_MS = 45_000;

export function freshRidePoint<T extends TripPoint>(point: T | null | undefined, observedAt: number | undefined, now: number): T | null {
  return point && observedAt !== undefined && now - observedAt < RIDE_LOCATION_FRESH_MS ? point : null;
}

/** Correlates writes and cleanup from one location watcher. Identity is still checked by the backend. */
export function newLocationSession(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * When a phone sharing its GPS sends a new point. Every send is a paid Convex call and re-runs every
 * open screen that shows the point, so a phone sends only when it moved, and a still phone sends a
 * heartbeat often enough that its point never looks stale (RIDE_LOCATION_FRESH_MS).
 */
export const LOCATION_SEND = { minMs: 15_000, heartbeatMs: 30_000, minMoveMeters: 30 } as const;

export function shouldSendLocation(last: (TripPoint & { at: number }) | null, next: TripPoint, now: number): boolean {
  if (!last) return true;
  const elapsed = now - last.at;
  if (elapsed >= LOCATION_SEND.heartbeatMs) return true;
  return elapsed >= LOCATION_SEND.minMs && metersBetween(last, next) >= LOCATION_SEND.minMoveMeters;
}

function metersBetween(a: TripPoint, b: TripPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
