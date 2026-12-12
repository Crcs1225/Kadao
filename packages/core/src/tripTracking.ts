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

/** Upload a useful change, or refresh the timestamp periodically while stopped. */
export function shouldPublishRidePoint(previous: (TripPoint & { at: number }) | null, next: TripPoint, now: number) {
  if (!previous) return true;
  const elapsed = now - previous.at;
  return elapsed >= RIDE_LOCATION_HEARTBEAT_MS ||
    (elapsed >= RIDE_LOCATION_UPLOAD_MS && tripDistanceKm(previous, next) * 1_000 >= RIDE_LOCATION_MOVE_METERS);
}

export function freshRidePoint<T extends TripPoint>(point: T | null | undefined, observedAt: number | undefined, now: number): T | null {
  return point && observedAt !== undefined && now - observedAt < RIDE_LOCATION_FRESH_MS ? point : null;
}

/** Correlates writes and cleanup from one location watcher. Identity is still checked by the backend. */
export function newLocationSession(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
