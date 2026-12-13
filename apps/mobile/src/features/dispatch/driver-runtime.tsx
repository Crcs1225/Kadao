import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { afterSteps, currentTrip } from '@kadao/core';
import { useWaiting } from '@/features/offline/outbox';

import { errorMessage } from '@/lib/format';
import { manilaToday } from '@/lib/time';
import { useTenant } from '@/lib/session';

import { startDriverTracking, stopDriverTracking, type TrackingState } from './driver-tracking';
import { OfferSheet } from './offer-sheet';

const TrackingContext = createContext<TrackingState>('off');
export const useDriverTracking = () => useContext(TrackingContext);

/**
 * The approved driver's live state; null while the account is not approved, undefined while loading. Steps still
 * waiting for signal are already in it: a started trip is under way, an ended one is over, and the next booked ride
 * takes its place an hour before pickup.
 */
export function useDriverHome() {
  const account = useQuery(api.dispatch.driverAccount, {});
  const approved = account?.status === 'approved';
  const { tenantSlug } = useTenant();
  const launch = useQuery(api.catalog.launchStatus, approved ? { tenantSlug } : 'skip');
  const home = useQuery(api.dispatch.driverHome, launch?.settingsReady ? { onDate: manilaToday() } : 'skip');
  const waiting = useWaiting();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const shown = useMemo(() => {
    if (!home) return home;
    const trips = afterSteps([...(home.trip ? [home.trip] : []), ...home.upcoming], waiting);
    const trip = currentTrip(trips, (x) => x.charter?.pickupAt ?? null, now);
    return { ...home, trip, upcoming: trips.filter((x) => x !== trip) };
  }, [home, waiting, now]);
  if (account === undefined || (approved && launch === undefined)) return undefined;
  return approved && launch?.settingsReady ? shown : null;
}

/**
 * What must work on every driver page, not only Home: a ride offer opens over whatever is on screen (it waits
 * 30 seconds), and GPS is shared for the ride being served until it ends (decided 2026-12-08).
 */
export function DriverRuntime({ children }: { children: ReactNode }) {
  const home = useDriverHome();
  const respond = useMutation(api.dispatch.respond);
  const [tracking, setTracking] = useState<TrackingState>('off');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; offerId: string } | null>(null);
  const pending = useRef(false);
  const loaded = home !== undefined && home !== null;
  const sharingFor = home?.trip?.bookingId ?? null;
  const offer = home?.offer ?? null;

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    if (sharingFor) void startDriverTracking(sharingFor).then((s) => { if (!cancelled) setTracking(s); }).catch(() => { if (!cancelled) setTracking('unavailable'); });
    else void stopDriverTracking().then(() => { if (!cancelled) setTracking('off'); });
    return () => { cancelled = true; };
  }, [loaded, sharingFor]);

  async function answer(offerId: Id<'offers'>, accept: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(accept ? 'accept' : 'decline');
    setError(null);
    try {
      await respond({ offerId, accept });
      // The ride is on Home.
      if (accept) router.navigate('/driver');
    } catch (e) {
      setError({ message: errorMessage(e), offerId });
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  return (
    <TrackingContext value={tracking}>
      {children}
      {offer && home ? (
        <OfferSheet key={offer.offerId} offer={offer} skipsLeft={home.skipsLeft} busy={busy} error={error?.offerId === offer.offerId ? error.message : null} onRespond={(accept) => answer(offer.offerId, accept)} />
      ) : null}
    </TrackingContext>
  );
}
