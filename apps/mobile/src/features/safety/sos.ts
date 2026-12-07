import type { Id } from '@kadao/backend/dataModel';
import * as Location from 'expo-location';
import { Share } from 'react-native';

/** What the message says about the trip (any part may be missing outside a trip). */
export interface SosTrip {
  bookingId: Id<'bookings'> | null;
  driverName?: string;
  plate?: string;
  vehicle?: string;
  tripCode?: string;
  destination?: string;
}

/** A cached fix older than this is not sent: it could be far from where the person is now. */
export const MAX_CACHED_FIX_AGE_MS = 10 * 60 * 1000;

export interface SosPosition {
  lat: number;
  lng: number;
  /** Set when the fix is a cached one (no fresh GPS fix in time): its age in minutes. */
  ageMinutes: number | null;
}

async function currentPosition(): Promise<SosPosition | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
  } catch {
    return null;
  }
  // A fresh fix, but never wait more than 8 s: an emergency must not hang on GPS.
  // Each source fails on its own, so a failed fresh fix still leaves the recent cached one.
  const fresh = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
  if (fresh) return { lat: fresh.coords.latitude, lng: fresh.coords.longitude, ageMinutes: null };
  const last = await Location.getLastKnownPositionAsync({ maxAge: MAX_CACHED_FIX_AGE_MS }).catch(() => null);
  if (!last || Date.now() - last.timestamp > MAX_CACHED_FIX_AGE_MS) return null;
  return { lat: last.coords.latitude, lng: last.coords.longitude, ageMinutes: Math.max(1, Math.round((Date.now() - last.timestamp) / 60000)) };
}

export function sosMessage(trip: SosTrip, position: SosPosition | { lat: number; lng: number; ageMinutes?: number | null } | null) {
  const lines = ['SOS from Kadao (Bolinao). I need help.'];
  if (position) {
    const link = `https://maps.google.com/?q=${position.lat.toFixed(6)},${position.lng.toFixed(6)}`;
    lines.push(position.ageMinutes ? `My last known location (about ${position.ageMinutes} min ago): ${link}` : `My location: ${link}`);
  } else lines.push('My location: not available (no GPS permission or signal).');
  if (trip.driverName || trip.plate) lines.push(`Kadao driver: ${[trip.driverName, trip.vehicle, trip.plate].filter(Boolean).join(', ')}`);
  if (trip.destination) lines.push(`Going to: ${trip.destination}`);
  if (trip.tripCode) lines.push(`Trip code: ${trip.tripCode}`);
  lines.push('Emergency: call 911.');
  return lines.join('\n');
}

/**
 * D-09: share the location and trip details through the phone's share sheet (SMS, Messenger, …),
 * and log the SOS for the LGU. The share sheet opens even if logging fails (no signal).
 */
export async function shareSos(trip: SosTrip, logSos: (args: { bookingId: Id<'bookings'> | null; lat: number | null; lng: number | null }) => Promise<unknown>) {
  const position = await currentPosition();
  void logSos({ bookingId: trip.bookingId, lat: position?.lat ?? null, lng: position?.lng ?? null }).catch(() => undefined);
  await Share.share({ message: sosMessage(trip, position) });
}

/** Shown when the share sheet or the dialer cannot open, so the person is never left without a next step. */
export const SOS_FALLBACK_ERROR = 'Could not open sharing on this phone. Call 911, or send your location from your maps app.';
