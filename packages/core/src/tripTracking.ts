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


export const RIDE_LOCATION_UPLOAD_MS = 30_000;
export const RIDE_LOCATION_HEARTBEAT_MS = 120_000;
export const RIDE_LOCATION_FRESH_MS = 180_000;
const RIDE_LOCATION_MOVE_METERS = 40;

export function tripDistanceKm(from: TripPoint, to: TripPoint) {
  const radians = Math.PI / 180;
  const latDelta = (to.lat - from.lat) * radians;
  const lngDelta = (to.lng - from.lng) * radians;
  const a = Math.sin(latDelta / 2) ** 2 +
    Math.cos(from.lat * radians) * Math.cos(to.lat * radians) * Math.sin(lngDelta / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

/**
 * The server accepts a point this much earlier than the phone's own schedule, so network timing never
 * makes it silently drop an update the phone believes it sent.
 */
export const RIDE_LOCATION_SERVER_GRACE_MS = 5_000;

/** Upload a useful change, or refresh the timestamp periodically while stopped. */
export function shouldPublishRidePoint(previous: (TripPoint & { at: number }) | null, next: TripPoint, now: number, graceMs = 0) {
  if (!previous) return true;
  const elapsed = now - previous.at + graceMs;
  return elapsed >= RIDE_LOCATION_HEARTBEAT_MS ||
    (elapsed >= RIDE_LOCATION_UPLOAD_MS && tripDistanceKm(previous, next) * 1_000 >= RIDE_LOCATION_MOVE_METERS);
}

/**
 * Server-side throttle for a stored live point. A new watcher session (app restart) may write early,
 * but never more often than the upload interval, so changing the session id cannot bypass the throttle.
 */
export function shouldStoreRidePoint(
  current: (TripPoint & { sessionId?: string; updatedAt: number }) | null,
  sessionId: string | undefined,
  next: TripPoint,
  now: number,
) {
  if (!current) return true;
  if (current.sessionId === sessionId) {
    return shouldPublishRidePoint({ ...current, at: current.updatedAt }, next, now, RIDE_LOCATION_SERVER_GRACE_MS);
  }
  const elapsed = now - current.updatedAt + RIDE_LOCATION_SERVER_GRACE_MS;
  return elapsed >= (sessionId === undefined ? RIDE_LOCATION_FRESH_MS : RIDE_LOCATION_UPLOAD_MS);
}

/** Rough straight-line drive time; no traffic or road routing, so screens show it as "About N min" */
export function estimateDriveMinutes(from: TripPoint, to: TripPoint) {
  const effectiveKmPerHour = 18;
  return Math.max(1, Math.ceil(tripDistanceKm(from, to) / effectiveKmPerHour * 60));
}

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
