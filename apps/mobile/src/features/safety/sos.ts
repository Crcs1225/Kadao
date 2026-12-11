import * as Location from 'expo-location';
import { Linking, Platform, Share } from 'react-native';

import { submit } from '@/features/offline/outbox';

/** What the message says about the trip (any part may be missing outside a trip). */
export interface SosTrip {
  bookingId: string | null;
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

/** Kept on the phone and sent to Kadao as soon as there is signal, before anything else that waits. */
async function raise(owner: string | null, trip: SosTrip) {
  const position = await currentPosition();
  if (owner) void submit(owner, { kind: 'sos', bookingId: trip.bookingId, lat: position?.lat ?? null, lng: position?.lng ?? null }).catch(() => undefined);
  return sosMessage(trip, position);
}

/** D-09: tell Kadao, and share the location and trip details through the phone's share sheet (SMS, Messenger, …). */
export async function shareSos(owner: string | null, trip: SosTrip) {
  await Share.share({ message: await raise(owner, trip) });
}

/** The same by text message to the emergency contact: gets through where mobile data does not. */
export async function textSos(owner: string | null, trip: SosTrip, phone: string) {
  const body = encodeURIComponent(await raise(owner, trip));
  await Linking.openURL(`sms:${phone.replace(/[^+\d]/g, '')}${Platform.OS === 'ios' ? '&' : '?'}body=${body}`);
}

/** Shown when the share sheet or the dialer cannot open, so the person is never left without a next step. */
export const SOS_FALLBACK_ERROR = 'Could not open sharing on this phone. Call 911, or send your location from your maps app.';
