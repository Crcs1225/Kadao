import { describe, expect, it, vi } from 'vitest';

import { createQueue, type Entry, type Outcome } from './queue';

const start = (bookingId: string): Entry => ({ kind: 'start', bookingId, tripCode: 'BLN-7K2Q', id: `${bookingId}:start`, owner: 'me', at: 1 });
const end = (bookingId: string): Entry => ({ kind: 'end', bookingId, cashShown: 0, id: `${bookingId}:end`, owner: 'me', at: 2 });
const sos: Entry = { kind: 'sos', bookingId: null, lat: null, lng: null, id: 'sos-1', owner: 'me', at: 3 };

function setup(saved: Entry[] | null = null) {
  const disk = { entries: saved };
  const signal = { on: true };
  const sent: string[] = [];
  const answers: Record<string, Outcome> = {};
  const q = createQueue({
    load: async () => disk.entries,
    save: async (e) => { disk.entries = e; },
    send: async (e) => {
      if (!signal.on) throw new Error('no signal');
      sent.push(e.id);
      return answers[e.id] ?? { ok: true };
    },
  });
  return { q, disk, signal, sent, answers };
}

describe('things waiting for signal', () => {
  it('TC-P1-09-01 are on the phone before they are sent, and survive a restart', async () => {
    const a = setup();
    a.signal.on = false;
    await a.q.add(start('a'));
    await a.q.add(start('a'));
    await a.q.flush('me');
    expect(a.disk.entries).toEqual([start('a')]);
    const b = setup(a.disk.entries);
    await b.q.add(end('a'));
    await b.q.flush('me');
    expect(b.sent).toEqual(['a:start', 'a:end']);
    expect(b.disk.entries).toEqual([]);
  });

  it('TC-P1-14-01 SOS does not wait for a trip step that hangs', async () => {
    let free = () => {};
    const sent: string[] = [];
    const q = createQueue({ load: async () => null, save: async () => {}, send: async (e) => { if (e.kind !== 'sos') await new Promise<void>((r) => { free = r; }); sent.push(e.id); return { ok: true }; } });
    await q.add(start('a'));
    const first = q.flush('me');
    await q.add(sos);
    void q.flush('me');
    await vi.waitFor(() => expect(sent).toEqual(['sos-1']));
    free();
    await first;
    expect(q.entries()).toEqual([]);
  });

  it('a refused start drops the end of that trip and tells whoever waits', async () => {
    const { q, answers, sent } = setup();
    answers['a:start'] = { ok: false, error: { code: 'cannot_start' }, reported: true };
    await q.add(start('a'));
    await q.add(end('a'));
    await q.add(start('b'));
    const answer = q.answer('a:start', 1000);
    await q.flush('me');
    expect(await answer).toMatchObject({ ok: false });
    expect(sent).toEqual(['a:start', 'b:start']);
    expect(q.entries()).toEqual([]);
  });

  it('keeps another person\'s, and gives up waiting for an answer in time', async () => {
    const { q, sent } = setup();
    await q.add({ ...start('a'), owner: 'someone else' });
    await q.flush('me');
    expect(sent).toEqual([]);
    expect(await q.answer('a:start', 5)).toBeNull();
    expect(q.entries()).toHaveLength(1);
  });
});
