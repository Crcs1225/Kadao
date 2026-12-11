import type { TripStep } from '@kadao/core';

/** Something the person did that Kadao must hear about, kept until the server answered. */
export type Action = TripStep | { kind: 'sos'; bookingId: string | null; lat: number | null; lng: number | null };
export type Entry = Action & {
  /** The same action has the same id, so pressing or sending twice counts once. */
  id: string;
  /** Whose it is: on a shared phone, nobody else sends it. */
  owner: string;
  /** When it happened, by the server's clock. */
  at: number;
};
export type Outcome = { ok: true } | { ok: false; error: unknown; reported: boolean };

interface Deps {
  load: () => Promise<Entry[] | null>;
  save: (entries: Entry[]) => Promise<void>;
  /** Resolves with the server's answer; rejects when it did not arrive. */
  send: (entry: Entry) => Promise<Outcome>;
}

/**
 * The list of things to send. SOS has its own lane, so it never waits behind a trip step (TC-P1-14-01). A trip's steps
 * go in order; a refused start takes the end of the same trip with it, because the server's state counts.
 */
export function createQueue({ load, save, send }: Deps) {
  let entries: Entry[] = [];
  const listeners = new Set<() => void>();
  const waiting = new Map<string, ((o: Outcome) => void)[]>();
  const busy = { sos: false, trip: false };

  const set = (next: Entry[]) => {
    entries = next;
    listeners.forEach((l) => l());
    return save(next).catch(() => undefined); // It still lasts until the app closes.
  };
  const ready = load().catch(() => null).then((saved) => {
    if (saved?.length) void set([...saved, ...entries.filter((e) => !saved.some((s) => s.id === e.id))]);
  });

  function settle(entry: Entry, outcome: Outcome) {
    const dropped = entries.filter((e) => e.id === entry.id || (!outcome.ok && entry.kind === 'start' && e.kind === 'end' && e.bookingId === entry.bookingId));
    void set(entries.filter((e) => !dropped.includes(e)));
    for (const e of dropped) {
      waiting.get(e.id)?.forEach((done) => done(outcome));
      waiting.delete(e.id);
    }
  }

  async function run(lane: 'sos' | 'trip', owner: string) {
    if (busy[lane]) return;
    busy[lane] = true;
    const failed = new Set<string | null>();
    try {
      for (;;) {
        const next = entries.find((e) => e.owner === owner && (e.kind === 'sos') === (lane === 'sos') && !failed.has(lane === 'sos' ? e.id : e.bookingId));
        if (!next) break;
        try {
          settle(next, await send(next));
        } catch {
          failed.add(lane === 'sos' ? next.id : next.bookingId);
        }
      }
    } finally {
      busy[lane] = false;
    }
  }

  return {
    ready,
    entries: () => entries,
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    /** Kept on the phone before anything else happens. */
    add: async (entry: Entry) => {
      await ready;
      if (!entries.some((e) => e.id === entry.id)) await set([...entries, entry]);
    },
    /** The server's answer, or null if none came within `ms`. */
    answer: (id: string, ms: number) => new Promise<Outcome | null>((resolve) => {
      if (!entries.some((e) => e.id === id)) return resolve(null);
      const timer = setTimeout(() => resolve(null), ms);
      waiting.set(id, [...(waiting.get(id) ?? []), (o) => { clearTimeout(timer); resolve(o); }]);
    }),
    /** Send everything this person has waiting. What fails stays for the next time. */
    flush: async (owner: string) => {
      await ready;
      await Promise.all([run('sos', owner), run('trip', owner)]);
    },
  };
}
