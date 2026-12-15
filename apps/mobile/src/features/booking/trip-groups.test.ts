import { describe, expect, it } from 'vitest';

import { byDay, byMonth, timeLabel } from './trip-groups';

const row = (id: string, when: string) => ({ id, at: Date.parse(`${when}:00+08:00`) });
const shape = (groups: { label: string; rows: { id: string }[] }[]) => groups.map((g) => [g.label, g.rows.map((r) => r.id)]);

describe('Trips groups', () => {
  it('puts upcoming bookings under their Manila day, soonest first', () => {
    const rows = [row('tour', '2026-12-19T16:00'), row('early', '2026-12-16T00:30'), row('stay', '2026-12-19T14:00'), row('dinner', '2026-12-15T18:30')];
    expect(shape(byDay(rows, '2026-12-15'))).toEqual([['Today', ['dinner']], ['Tomorrow', ['early']], ['Sat, Dec 19', ['stay', 'tour']]]);
  });

  it('puts past bookings under their Manila month, newest first', () => {
    // 1 December, 00:30 in Manila is still 30 November in UTC.
    const rows = [row('nov', '2026-11-30T23:00'), row('dec', '2026-12-01T00:30'), row('last', '2026-12-10T09:00')];
    expect(shape(byMonth(rows))).toEqual([['December 2026', ['last', 'dec']], ['November 2026', ['nov']]]);
  });

  it('shows Manila clock times', () => {
    expect(timeLabel(row('x', '2026-12-15T18:30').at).replace(/\s/g, ' ')).toBe('6:30 PM');
  });
});
