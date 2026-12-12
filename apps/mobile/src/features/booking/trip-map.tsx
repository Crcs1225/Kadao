import { api } from '@kadao/backend/api';
import { freshRidePoint, newLocationSession, RIDE_LOCATION_UPLOAD_MS, shouldPublishRidePoint, tripTrackingLeg } from '@kadao/core';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import * as Location from 'expo-location';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Button, Card, Text } from '@/components/ui';

import { TripMapView, type TripPin } from './trip-map-view';

type Point = { lat: number; lng: number };

export function TripMap({ bookingId, role }: { bookingId: Id<'bookings'>; role: 'driver' | 'passenger' }) {
  const driver = role === 'driver';
  const focused = useIsFocused();
  const passengerMap = useQuery(api.bookings.tripMap, focused && !driver ? { bookingId } : 'skip');
  const driverMap = useQuery(api.bookings.driverTripMap, focused && driver ? { bookingId } : 'skip');
  const updateDriver = useMutation(api.bookings.updateLiveLocation);
  const stopDriver = useMutation(api.bookings.stopLiveLocation);
  const sharePassenger = useMutation(api.bookings.shareMyLocation);
  const stopPassenger = useMutation(api.bookings.stopSharingMyLocation);
  const stopRemote = driver ? stopDriver : stopPassenger;
  const publish = driver ? updateDriver : sharePassenger;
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

  useFocusEffect(useCallback(() => () => {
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
  }, [bookingId, stopRemote]));

  async function start() {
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
      const watch = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: RIDE_LOCATION_UPLOAD_MS / 2, distanceInterval: 0 },
        ({ coords, timestamp }) => {
          if (session !== generation.current) return;
          const point = { lat: coords.latitude, lng: coords.longitude };
          setPosition({ ...point, at: timestamp });
          const at = Date.now();
          if (inFlight.current || at - lastAttempt.current < RIDE_LOCATION_UPLOAD_MS || !shouldPublishRidePoint(lastPublished.current, point, at)) return;
          lastAttempt.current = at;
          const request = publish({ bookingId, sessionId, ...point });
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
      setState('off');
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

  const trip = driver ? driverMap : passengerMap;
  if (trip === null) return null;
  const other = driver ? driverMap?.passenger : passengerMap?.driver;
  const updated = driver ? driverMap?.passenger?.at : passengerMap?.driver?.updatedAt;
  const pins: TripPin[] = [];
  if (trip?.pickup && trip.status !== 'in_progress') pins.push({ ...trip.pickup, id: 'pickup', title: 'Pickup', color: '#6753c9' });
  if (trip?.dropoff && (driver || trip.status === 'in_progress')) pins.push({ ...trip.dropoff, id: 'destination', title: 'Destination', color: '#3a86ff' });
  const freshOther = freshRidePoint(other, updated, now);
  if (freshOther) {
    pins.push({ ...freshOther, id: 'other', title: driver ? 'Passenger' : 'Driver', color: '#16845b' });
  }
  const currentPosition = freshRidePoint(position, position?.at, now);
  if (currentPosition) pins.push({ ...currentPosition, id: 'me', title: 'You', color: '#2454bc' });

  const leg = tripTrackingLeg(trip?.status, trip?.pickup, trip?.dropoff, freshOther, currentPosition);
  return <Card className="gap-3">
    <Text weight="bold" className="text-lg">{driver ? 'Live trip map' : leg.title}</Text>
    <TripMapView key={leg.targetLabel} pins={pins} direction={driver ? undefined : leg.direction} follow={driver ? null : leg.position} />
    {!driver && leg.direction ? <Text className="text-xs text-muted">Dashed line shows the direction to {leg.targetLabel}.</Text> : null}
    <Text className="text-sm text-muted">
      {!driver && trip?.status === 'in_progress' && currentPosition ? 'Following your device location.' :
        pins.some((pin) => pin.id === 'other') ? `Your ${driver ? 'passenger' : 'driver'} is sharing GPS.` :
        `Waiting for your ${driver ? 'passenger' : 'driver'} to share a fresh position.`}
    </Text>
    {state === 'on' && !currentPosition ? <Text className="text-sm text-muted">Waiting for a GPS fix.</Text> : null}
    {message ? <Text accessibilityRole="alert" className="text-sm text-danger">{message}</Text> : null}
    <Button title={state === 'on' || state === 'stopping' ? 'Stop sharing GPS' : 'Share my GPS'}
      variant="outline" loading={state === 'starting' || state === 'stopping'}
      onPress={() => void (state === 'on' ? stop() : start())} />
  </Card>;
}
