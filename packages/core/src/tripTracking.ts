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
