import { describe, expect, it } from 'vitest';

import { tapStayDay, type StayDates } from './stay-dates';

const none = new Set<string>();
const start: StayDates = { checkIn: '2026-12-11', nights: 1, choosingEnd: false };

describe('choosing a stay on the calendar', () => {
  it('takes the check-in, then the check-out, also over a month end', () => {
    const first = tapStayDay(start, '2026-12-30', none, 30);
    expect(first).toEqual({ checkIn: '2026-12-30', nights: 1, choosingEnd: true });
    expect(tapStayDay(first, '2027-01-02', none, 30)).toEqual({ checkIn: '2026-12-30', nights: 3, choosingEnd: false });
  });

  it('starts again for the same or an earlier day, and for a stay that is too long', () => {
    const first = tapStayDay(start, '2026-12-20', none, 30);
    expect(tapStayDay(first, '2026-12-18', none, 30)).toEqual({ checkIn: '2026-12-18', nights: 1, choosingEnd: true });
    expect(tapStayDay(first, '2027-01-25', none, 30).checkIn).toBe('2027-01-25');
  });

  it('never covers a full night, but a guest may leave on a full day', () => {
    const full = new Set(['2026-12-22']);
    const first = tapStayDay(start, '2026-12-20', full, 30);
    expect(tapStayDay(first, '2026-12-22', full, 30)).toMatchObject({ checkIn: '2026-12-20', nights: 2 });
    expect(tapStayDay(first, '2026-12-23', full, 30)).toEqual({ checkIn: '2026-12-23', nights: 1, choosingEnd: true });
    expect(tapStayDay(start, '2026-12-22', full, 30)).toBe(start);
  });
});
