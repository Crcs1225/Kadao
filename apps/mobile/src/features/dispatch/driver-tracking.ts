import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { newLocationSession, shouldSendLocation } from '@kadao/core';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { convex } from '@/lib/convex';

/**
 * The driver's position during a ride, also with the screen off or another app (Maps) in front
 * (decided 2026-12-08). Android shows a "sharing your location" notice while it runs; it starts when
 * the driver has a ride to serve and stops when the ride ends. Points are sent only after a real move
 * or as a 30 s heartbeat (shouldSendLocation), to keep Convex calls low.
 *
 * The task must be defined when the bundle loads (imported from app/_layout.tsx), not in a component.
 */
export const DRIVER_LOCATION_TASK = 'kadao-driver-location';

type Sharing = { bookingId: Id<'bookings'>; sessionId: string };
let sharing: Sharing | null = null;
let lastSent: { lat: number; lng: number; at: number } | null = null;

if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(DRIVER_LOCATION_TASK, async ({ data, error }) => {
    const current = sharing;
    if (error || !data || !current) return;
    const fix = data.locations[data.locations.length - 1];
    if (!fix) return;
    const point = { lat: fix.coords.latitude, lng: fix.coords.longitude };
    const now = Date.now();
    if (!shouldSendLocation(lastSent, point, now)) return;
    lastSent = { ...point, at: now };
    try {
      await convex.mutation(api.bookings.updateLiveLocation, { bookingId: current.bookingId, sessionId: current.sessionId, ...point });
    } catch {
      lastSent = null; // try again on the next fix
    }
  });
}

export type TrackingState = 'off' | 'on' | 'not_asked' | 'denied' | 'foreground_only' | 'unavailable';

/** Whether the phone already lets Kadao use location with the app closed. */
export async function canTrackInBackground() {
  if (Platform.OS === 'web') return false;
  return (await Location.getBackgroundPermissionsAsync().catch(() => null))?.granted ?? false;
}

/** Start sharing for this ride (asks for location "all the time" when not allowed yet: show LocationDisclosure first). */
export async function startDriverTracking(bookingId: Id<'bookings'>): Promise<TrackingState> {
  if (Platform.OS === 'web') return 'unavailable';
  if (sharing?.bookingId === bookingId && await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => false)) return 'on';
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) return 'denied';
  const background = await Location.requestBackgroundPermissionsAsync().catch(() => null);
  if (!background?.granted) return 'foreground_only';
  sharing = { bookingId, sessionId: newLocationSession() };
  lastSent = null;
  await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 10_000,
    distanceInterval: 0,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Kadao is sharing your location',
      notificationBody: 'Your passenger sees where you are until the ride ends.',
      notificationColor: '#3A86FF',
    },
  });
  return 'on';
}

/** Stop sharing (the ride ended, was given back, or the driver signed out). */
export async function stopDriverTracking() {
  if (Platform.OS === 'web') return;
  const ended = sharing;
  sharing = null;
  lastSent = null;
  if (await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => undefined);
  }
  if (ended) await convex.mutation(api.bookings.stopLiveLocation, ended).catch(() => undefined);
}
