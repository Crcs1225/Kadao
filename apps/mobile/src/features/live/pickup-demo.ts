import { tripDistanceKm, type TripPoint } from '@kadao/core';

export const PICKUP_DEMO_SPEED_KMH = 30;
export const PICKUP_DEMO_TARGET = { lat: 16.3897, lng: 119.8935 };

const PATH: TripPoint[] = [
  { lat: 16.3854, lng: 119.8881 },
  { lat: 16.3859, lng: 119.8909 },
  { lat: 16.3890, lng: 119.8923 },
  PICKUP_DEMO_TARGET,
];
const SEGMENTS = PATH.slice(1).map((to, index) => {
  const from = PATH[index]!;
  return { from, to, length: tripDistanceKm(from, to) };
});
const DISTANCE_KM = SEGMENTS.reduce((total, segment) => total + segment.length, 0);

export function pickupDemoAt(elapsedMs: number) {
  const travelled = Math.max(0, elapsedMs) * PICKUP_DEMO_SPEED_KMH / 3_600_000;
  const remaining = Math.max(0, DISTANCE_KM - travelled);
  let within = travelled;
  for (const { from, to, length } of SEGMENTS) {
    if (within < length) {
      const fraction = within / length;
      return {
        position: { lat: from.lat + (to.lat - from.lat) * fraction, lng: from.lng + (to.lng - from.lng) * fraction },
        etaMinutes: Math.ceil(remaining / PICKUP_DEMO_SPEED_KMH * 60),
      };
    }
    within -= length;
  }
  return { position: PICKUP_DEMO_TARGET, etaMinutes: 0 };
}
