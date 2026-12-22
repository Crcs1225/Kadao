import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useConvexAuth } from 'convex/react';
import * as Crypto from 'expo-crypto';
import { useEffect, useSyncExternalStore } from 'react';

import { convex } from '@/lib/convex';
import { keep, readKept } from '@/lib/kept';
import { useProfile } from '@/lib/session';

import { createQueue, type Action, type Outcome } from './queue';

/** What this person did that Kadao has not heard yet (starting and ending trips, SOS). Works before sign-in is ready. */
const queue = createQueue({
  load: () => readKept('outbox'),
  save: (entries) => keep('outbox', entries.length ? entries : null),
  send: async (e) => {
    if (e.kind === 'sos') {
      await convex.mutation(api.safety.logSos, { bookingId: e.bookingId as Id<'bookings'> | null, lat: e.lat, lng: e.lng, at: e.at, clientEventId: e.id });
      return { ok: true };
    }
    const bookingId = e.bookingId as Id<'bookings'>;
    return await convex.mutation(api.tripSync.save, { at: e.at, step: e.kind === 'start' ? { kind: 'start', bookingId, tripCode: e.tripCode, secret: e.secret } : { kind: 'end', bookingId, cashShown: e.cashShown, secret: e.secret, passengerLeft: e.passengerLeft } });
  },
});

/** The server's clock minus this phone's, so times are right on a phone with a wrong clock. */
let offset = 0;
void readKept<number>('clock').then((saved) => { offset = saved ?? 0; });

/** With signal the answer comes within a second or two; after this the person goes on and the phone sends it later. */
const ANSWER_MS = 8_000;

const isConnected = () => convex.connectionState().isWebSocketConnected;
export const useOnline = () => useSyncExternalStore((l) => convex.subscribeToConnectionState(l), isConnected, () => true);
export const useWaiting = () => useSyncExternalStore(queue.subscribe, queue.entries, queue.entries);

/** Who may send now: set by OutboxSender once signed in. */
let sender: string | null = null;

/**
 * Keep it on the phone, then send it. Returns the server's answer, or null when there is none yet: then it is safe on
 * the phone and goes out by itself.
 */
export async function submit(owner: string, action: Action): Promise<Outcome | null> {
  const id = action.kind === 'sos' ? `sos-${Crypto.randomUUID()}` : `${action.bookingId}:${action.kind}`;
  await queue.add({ ...action, id, owner, at: Date.now() + offset });
  if (sender !== owner || !isConnected()) return null;
  const answer = queue.answer(id, ANSWER_MS);
  void queue.flush(owner);
  return await answer;
}

/** Sends what waits whenever there is signal and its owner is signed in. Mounted once. */
export function OutboxSender() {
  const { isAuthenticated } = useConvexAuth();
  const me = useProfile()?._id ?? null;
  const online = useOnline();
  const waiting = useWaiting().some((e) => e.owner === me);
  const ready = isAuthenticated && online ? me : null;

  useEffect(() => {
    sender = ready;
    if (!ready) return;
    const asked = Date.now();
    convex.mutation(api.dispatch.serverTime, {}).then((time) => {
      const took = Date.now() - asked;
      if (took > 5_000) return;
      offset = Math.round(time - asked - took / 2);
      void keep('clock', offset).catch(() => undefined);
    }, () => undefined);
    return () => { sender = null; };
  }, [ready]);

  useEffect(() => {
    if (!ready || !waiting) return;
    void queue.flush(ready);
    const timer = setInterval(() => void queue.flush(ready), 10_000);
    return () => clearInterval(timer);
  }, [ready, waiting]);
  return null;
}
