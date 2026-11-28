import { useEffect, useState } from 'react';

/** Advance a server timestamp with a monotonic clock so wall-clock changes don't move deadlines. */
export function useServerClock(
  sampleServerTime: () => Promise<number>,
  enabled: boolean,
  connection: number,
  activation: number | string,
) {
  const [sample, setSample] = useState<{ connection: number; activation: number | string; now: number }>();

  useEffect(() => {
    if (!enabled) return;

    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let tick: ReturnType<typeof setInterval> | undefined;

    async function sampleClock() {
      const sent = performance.now();
      try {
        const serverNow = await sampleServerTime();
        if (stopped) return;
        const received = performance.now();
        const midpoint = (sent + received) / 2;
        const update = () => setSample({ connection, activation, now: serverNow + performance.now() - midpoint });
        update();
        tick = setInterval(update, 250);
      } catch {
        if (!stopped) retry = setTimeout(() => void sampleClock(), 1000);
      }
    }

    void sampleClock();
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(tick);
    };
  }, [activation, connection, enabled, sampleServerTime]);

  return enabled && sample?.connection === connection && sample.activation === activation ? sample.now : null;
}
