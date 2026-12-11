import { ConvexReactClient } from 'convex/react';

const url = process.env.EXPO_PUBLIC_CONVEX_URL;
if (!url) throw new Error('EXPO_PUBLIC_CONVEX_URL is not set. Copy apps/mobile/.env.example to .env.local.');

export const convex = new ConvexReactClient(url, { unsavedChangesWarning: false });

/** Whether Kadao's server can be reached right now, apart from the live connection. */
export async function reachable(ms = 5_000): Promise<boolean> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    return (await fetch(`${url}/version`, { signal: stop.signal, cache: 'no-store' })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
