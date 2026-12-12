import { describe, expect, it } from 'vitest';

import { cn } from './cn';
import { manilaAt, manilaHour, manilaPickupAt, manilaToday } from './time';

describe('Manila time (independent of device timezone)', () => {
  // 2026-11-30 23:30 Manila = 2026-11-30 15:30 UTC
  const lateNight = Date.UTC(2026, 10, 30, 15, 30);

  it('uses the Manila calendar day, not UTC', () => {
    expect(manilaToday(lateNight)).toBe('2026-11-30');
    expect(manilaToday(Date.UTC(2026, 10, 30, 16, 30))).toBe('2026-12-01'); // 00:30 Manila
  });

  it('tomorrow 9:00 AM is 01:00 UTC on the next Manila day', () => {
    expect(new Date(manilaAt(1, 9, lateNight)).toISOString()).toBe('2026-12-01T01:00:00.000Z');
  });

  it('greeting hour is Manila hour', () => {
    expect(manilaHour(lateNight)).toBe(23);
  });

  it('accepts minute-level pickup times today and tomorrow in Manila', () => {
    expect(manilaPickupAt('2026-11-30', '23:45', lateNight)).toBe(Date.UTC(2026, 10, 30, 15, 45));
    expect(manilaPickupAt('2026-12-01', '14:37', lateNight)).toBe(Date.UTC(2026, 11, 1, 6, 37));
  });

  it('rejects the current time, past times, invalid times and days beyond tomorrow', () => {
    expect(manilaPickupAt('2026-11-30', '23:30', lateNight)).toBeNull();
    expect(manilaPickupAt('2026-11-30', '20:00', lateNight)).toBeNull();
    expect(manilaPickupAt('2026-12-01', '24:10', lateNight)).toBeNull();
    expect(manilaPickupAt('2026-12-02', '09:00', lateNight)).toBeNull();
  });
});

describe('cn (class merging)', () => {
  it('lets the caller override a default text color', () => {
    expect(cn('text-ink font-sans-bold', 'text-danger')).toBe('font-sans-bold text-danger');
  });
  it('keeps size and color as separate groups', () => {
    expect(cn('text-ink font-sans', 'text-sm')).toBe('text-ink font-sans text-sm');
    expect(cn('text-ink', 'text-[10px] text-muted')).toBe('text-[10px] text-muted');
  });
  it('lets a caller override a card background', () => {
    expect(cn('rounded-card bg-white p-5', 'bg-cream')).toBe('rounded-card p-5 bg-cream');
  });
});
