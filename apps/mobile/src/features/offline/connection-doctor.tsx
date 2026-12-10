import { reloadAppAsync } from 'expo';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { convex, reachable } from '@/lib/convex';
import { keep, readKept } from '@/lib/kept';

const CHECK_MS = 15_000;
const STUCK_CHECKS = 3;
const ONCE_PER_MS = 5 * 60_000;

/**
 * The connection normally comes back by itself. After a long time without signal it can stay stuck although the server
 * can be reached (a sign-in renewal that failed halfway): then the app starts again, which loses nothing, because
 * everything that matters is kept on the phone.
 */
export function ConnectionDoctor() {
  useEffect(() => {
    let stuck = 0;
    const timer = setInterval(() => void (async () => {
      if (AppState.currentState !== 'active' || convex.connectionState().isWebSocketConnected || !(await reachable())) {
        stuck = 0;
        return;
      }
      stuck += 1;
      if (stuck < STUCK_CHECKS) return;
      stuck = 0;
      const before = (await readKept<number>('restarted')) ?? 0;
      if (Math.abs(Date.now() - before) < ONCE_PER_MS) return;
      await keep('restarted', Date.now()).catch(() => undefined);
      await reloadAppAsync('connection stuck');
    })(), CHECK_MS);
    return () => clearInterval(timer);
  }, []);
  return null;
}
