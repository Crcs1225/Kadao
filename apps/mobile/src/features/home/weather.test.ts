import { describe, expect, it } from 'vitest';

import { FIL } from '../../lib/fil';

import { daysFrom, readWeather, skyLabel, stillUseful } from './weather';

const now = Date.parse('2026-12-15T23:45:00+08:00');
const answer = {
  current: { temperature_2m: 26.3, weather_code: 0, is_day: 0 },
  daily: { time: ['2026-12-15', '2026-12-16', '2026-12-17'], weather_code: [0, 61, 2], temperature_2m_max: [30.6, 28.2, 29], temperature_2m_min: [25.6, 24.4, 24], precipitation_probability_max: [5, 80, null] },
};

describe('weather on Home', () => {
  it('reads the service answer and shows today and the days after it', () => {
    const w = readWeather(answer, now)!;
    expect(w).toMatchObject({ temp: 26, code: 0, day: false });
    expect(w.days[0]).toEqual({ date: '2026-12-15', high: 31, low: 26, code: 0, rain: 5 });
    expect(daysFrom(w, '2026-12-15')).toHaveLength(3);
    // Saved before midnight, read after it: yesterday is gone.
    expect(daysFrom(w, '2026-12-16').map((d) => d.rain)).toEqual([80, 0]);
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
