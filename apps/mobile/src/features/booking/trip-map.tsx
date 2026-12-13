import { api } from '@kadao/backend/api';
import { freshRidePoint, newLocationSession, RIDE_LOCATION_UPLOAD_MS, shouldPublishRidePoint, tripTrackingLeg } from '@kadao/core';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Location from 'expo-location';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { Button, Card, ErrorText, Text } from '@/components/ui';

import { LiveMap } from '@/features/maps/live-map';
import type { MapPin } from '@/features/maps/map-pin';
import { useT } from '@/lib/i18n';

type Point = { lat: number; lng: number };

/** `autoSharing`: the driver's phone already shares in the background (driver-tracking.ts), so no share button. */
export function TripMap({ bookingId, role, autoSharing = false }: { bookingId: Id<'bookings'>; role: 'driver' | 'passenger'; autoSharing?: boolean }) {
  const t = useT();
  const driver = role === 'driver';
  const focused = useIsFocused();
  const passengerMap = useQuery(api.bookings.tripMap, focused && !driver ? { bookingId } : 'skip');
  const driverMap = useQuery(api.bookings.driverTripMap, focused && driver ? { bookingId } : 'skip');
  const updateDriver = useMutation(api.bookings.updateLiveLocation);
  const stopDriver = useMutation(api.bookings.stopLiveLocation);
  const sharePassenger = useMutation(api.bookings.shareMyLocation);
  const stopPassenger = useMutation(api.bookings.stopSharingMyLocation);
  const stopRemote = driver ? stopDriver : stopPassenger;
  const subscription = useRef<Location.LocationSubscription | null>(null);
  const generation = useRef(0);
  const activeSession = useRef<string | null>(null);
  const inFlight = useRef<Promise<unknown> | null>(null);
  const lastAttempt = useRef(0);
  const lastPublished = useRef<(Point & { at: number }) | null>(null);
  const [state, setState] = useState<'off' | 'starting' | 'on' | 'stopping'>('off');
  const [position, setPosition] = useState<(Point & { at: number }) | null>(null);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  // Keep the screen on while this phone shares GPS: a locked phone stops sending (foreground only, decided 2026-12-06).
  useEffect(() => {
    if (state !== 'on') return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => { void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined); };
  }, [state]);

  const trip = driver ? driverMap : passengerMap;
  const stopOnExit = useCallback(() => {
    generation.current++;
    const sessionId = activeSession.current;
    activeSession.current = null;
    subscription.current?.remove();
    subscription.current = null;
    setState('off');
    setPosition(null);
    setMessage('');
    if (sessionId) void Promise.resolve(inFlight.current).catch(() => undefined)
      .then(() => stopRemote({ bookingId, sessionId })).catch(() => undefined);
  }, [bookingId, stopRemote]);

  const assignedDriverId = passengerMap?.assignedDriverId;
  const canShare = focused && trip != null && (driver || !!assignedDriverId);
  useEffect(() => {
    if (canShare) return stopOnExit;
  }, [assignedDriverId, canShare, stopOnExit]);
  useEffect(() => {
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'background') stopOnExit();
    });
    return () => appState.remove();
  }, [stopOnExit]);

  async function start() {
    if (!canShare || activeSession.current || state !== 'off') return;
    const session = ++generation.current;
    setMessage('');
    setState('starting');
    lastAttempt.current = 0;
    lastPublished.current = null;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (session !== generation.current) return;
      if (!permission.granted) {
        setMessage('Allow location access in your phone settings to share GPS.');
        setState('off');
        return;
      }
      const sessionId = newLocationSession();
      activeSession.current = sessionId;
      // Only watcher updates are published. A recent fix can draw the local marker immediately.
      const recent = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 100 }).catch(() => null);
      if (session !== generation.current) return;
      if (recent) setPosition({ lat: recent.coords.latitude, lng: recent.coords.longitude, at: recent.timestamp });
      const watch = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: RIDE_LOCATION_UPLOAD_MS / 2, distanceInterval: 0 },
        ({ coords, timestamp }) => {
          if (session !== generation.current) return;
          const point = { lat: coords.latitude, lng: coords.longitude };
          setPosition({ ...point, at: timestamp });
          const at = Date.now();
          if (inFlight.current || at - lastAttempt.current < RIDE_LOCATION_UPLOAD_MS || !shouldPublishRidePoint(lastPublished.current, point, at)) return;
          lastAttempt.current = at;
          const update = { bookingId, sessionId, ...point };
          const request = driver ? updateDriver(update) : sharePassenger({ ...update, assignedDriverId: assignedDriverId ?? undefined });
          inFlight.current = request;
          void request.then(() => {
            if (session === generation.current) {
              lastPublished.current = { ...point, at: Date.now() };
              setMessage('');
            }
          }).catch(() => {
            if (session === generation.current) setMessage('Could not send your position. Kadao will retry on the next GPS update.');
          }).finally(() => {
            if (inFlight.current === request) inFlight.current = null;
          });
        },
      );
      if (session !== generation.current) {
        watch.remove();
        return;
      }
      subscription.current = watch;
      setState('on');
    } catch {
      if (session !== generation.current) return;
      stopOnExit();
      setMessage('Location is unavailable. Turn on location services and try again.');
    }
  }

  async function stop() {
    const session = ++generation.current;
    const sessionId = activeSession.current;
    activeSession.current = null;
    subscription.current?.remove();
    subscription.current = null;
    setState('stopping');
    setPosition(null);
    setMessage('');
    await Promise.resolve(inFlight.current).catch(() => undefined);
    try {
      if (sessionId) await stopRemote({ bookingId, sessionId });
    } catch {
      if (session === generation.current) setMessage('GPS stopped on this phone. The last shared position will expire shortly.');
    } finally {
      if (session === generation.current) setState('off');
    }
  }

  if (trip === null) return null;
  const other = driver ? driverMap?.passenger : passengerMap?.driver;
  const updated = driver ? driverMap?.passenger?.at : passengerMap?.driver?.updatedAt;
  const pins: MapPin[] = [];
  if (trip?.pickup && trip.status !== 'in_progress') pins.push({ ...trip.pickup, id: 'pickup', symbol: 'pickup', title: 'Pickup', color: '#6753c9' });
  if (trip?.dropoff && (driver || trip.status === 'in_progress')) pins.push({ ...trip.dropoff, id: 'destination', symbol: 'destination', title: 'Destination', color: '#3a86ff' });
  const freshOther = freshRidePoint(other, updated, now);
  if (freshOther) {
    pins.push({ ...freshOther, id: 'other', symbol: 'person', title: driver ? 'Passenger' : 'Driver', color: '#16845b' });
  }
  const currentPosition = freshRidePoint(position, position?.at, now);
  if (currentPosition) pins.push({ ...currentPosition, id: 'me', symbol: 'you', title: 'You', color: '#2454bc' });

  const leg = tripTrackingLeg(trip?.status, trip?.pickup, trip?.dropoff, freshOther, currentPosition);
  // Where the driver is heading now: the pickup, then the destination once the trip is under way.
  const navTarget = trip?.status === 'in_progress' ? trip?.dropoff : trip?.pickup;
  return <Card className="gap-3">
    <Text weight="bold" className="text-lg">{t(driver ? 'Live trip map' : leg.title)}</Text>
    <LiveMap key={leg.targetLabel} pins={pins.map((pin) => ({ ...pin, title: t(pin.title) }))} direction={driver ? undefined : leg.direction}
      fitAll={!driver && trip?.status === 'accepted'} follow={driver ? null : leg.position} />
    {!driver && leg.direction ? <Text className="text-xs text-muted">{t(leg.targetLabel === 'pickup'
      ? 'Dashed line shows the direction to the pickup.' : 'Dashed line shows the direction to the destination.')}</Text> : null}
    <Text className="text-sm text-muted">
      {!driver && trip?.status === 'in_progress' && currentPosition ? t('Following your device location.') :
        freshOther ? t(driver ? 'Your passenger is sharing GPS.' : 'Your driver is sharing GPS.') :
        t(driver ? 'Waiting for your passenger to share a fresh position.' : 'Waiting for your driver to share a fresh position.')}
    </Text>
    {other && updated !== undefined ? <Text className="text-xs text-muted">{t(driver
      ? 'Passenger location updated {when}.' : 'Driver location updated {when}.', { when: agoLabel(t, now - updated) })}</Text> : null}
    {state === 'on' && !currentPosition ? <Text className="text-sm text-muted">{t('Waiting for a GPS fix.')}</Text> : null}
    <ErrorText>{message && t(message)}</ErrorText>
    {!driver && state === 'off' ? <Text className="text-xs text-muted">{t('Share with your assigned driver for this trip only. This phone stops sending when you leave this screen or the trip ends. The last shared fix expires automatically.')}</Text> : null}
    {autoSharing || !canShare ? null : <Button title={t(state === 'on' || state === 'stopping' ? 'Stop sharing GPS' : 'Share my GPS')}
      variant="outline" loading={state === 'starting' || state === 'stopping'}
      onPress={() => void (state === 'on' ? stop() : start())} />}
    {driver && navTarget ? (
      <Button title={t(trip?.status === 'in_progress' ? 'Open the destination in Maps' : 'Open the pickup in Maps')} variant="ghost"
        onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${navTarget.lat},${navTarget.lng}`)} />
    ) : null}
    {driver && state === 'on' ? <Text className="text-xs text-muted">{t('Keep Kadao open while you drive: your passenger sees you only while the app is on screen. Come back here after using Maps.')}</Text> : null}
  </Card>;
}

const KEEP_AWAKE_TAG = 'kadao-trip-gps';

/** "just now", "2 min ago", "1 h ago". */
function agoLabel(t: ReturnType<typeof useT>, ms: number) {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return t('just now');
  if (min < 60) return t('{minutes} min ago', { minutes: min });
  return t('{hours} h ago', { hours: Math.floor(min / 60) });
}
