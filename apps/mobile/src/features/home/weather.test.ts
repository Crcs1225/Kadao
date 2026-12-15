import { describe, expect, it } from 'vitest';

import { FIL } from '../../lib/fil';

import { nextHours, readWeather, skyLabel, stillUseful } from './weather';

const now = Date.parse('2026-12-15T23:45:00+08:00');
const answer = {
  current: { temperature_2m: 26.3, weather_code: 0, is_day: 0 },
  hourly: { time: ['2026-12-15T23:00', '2026-12-16T00:00', '2026-12-16T06:00'], temperature_2m: [26.3, 26.1, 25.6], weather_code: [1, 0, 61], is_day: [0, 0, 1] },
};

describe('weather on Home', () => {
  it('reads the service answer and shows only the hours ahead', () => {
    const w = readWeather(answer, now)!;
    expect(w).toMatchObject({ temp: 26, code: 0, day: false });
    expect(nextHours(w, now).map((h) => h.temp)).toEqual([26, 26]);
    expect(nextHours(w, now + 3_600_000)).toHaveLength(1);
  });

  it('refuses an answer without weather', () => {
    for (const bad of [null, {}, { error: true, reason: 'limit' }]) expect(readWeather(bad, now)).toBeNull();
  });

  it('drops saved weather after half a day', () => {
    const w = readWeather(answer, now)!;
    expect(stillUseful(w, now + 11 * 3_600_000)).toBe(w);
    expect(stillUseful(w, now + 13 * 3_600_000)).toBeNull();
  });

  it('does not call the night sunny, and every sky is translated', () => {
    expect(skyLabel(0, false)).toBe('Clear night');
    for (let code = 0; code < 100; code++) for (const day of [true, false]) expect(FIL[skyLabel(code, day)], String(code)).toBeDefined();
  });
});
