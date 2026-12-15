/** `date` is the Manila day, "2026-12-16"; `rain` is the chance of rain in percent. */
export type WeatherDay = { date: string; high: number; low: number; code: number; rain: number };
export type Weather = { at: number; temp: number; code: number; day: boolean; days: WeatherDay[] };

/** Saved weather older than this says nothing about now. */
const KEEP_MS = 12 * 3_600_000;
/** From this age on, the time of the saved weather is shown with it. */
export const OLD_MS = 90 * 60_000;

/** Open-Meteo: free, no key, open data. Times come in Manila time. */
export const weatherUrl = (lat: number, lng: number) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=Asia%2FManila`;

type Answer = {
  current?: { temperature_2m: number; weather_code: number; is_day: number };
  daily?: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[] };
};

export function readWeather(answer: unknown, now: number): Weather | null {
  const { current, daily } = (answer ?? {}) as Answer;
  if (typeof current?.temperature_2m !== 'number' || !daily) return null;
  return {
    at: now,
    temp: Math.round(current.temperature_2m),
    code: current.weather_code,
    day: current.is_day === 1,
    days: daily.time.map((date, i) => ({
      date,
      high: Math.round(daily.temperature_2m_max[i]!),
      low: Math.round(daily.temperature_2m_min[i]!),
      code: daily.weather_code[i]!,
      rain: daily.precipitation_probability_max[i] ?? 0,
    })),
  };
}

export const stillUseful = (w: Weather | null, now: number) => (w && now - w.at < KEEP_MS && now >= w.at ? w : null);

export const daysFrom = (w: Weather, today: string) => w.days.filter((d) => d.date >= today);

/** WMO weather codes: what to call them. The same clear sky is not sunny at night. */
export function skyLabel(code: number, day: boolean) {
  if (code === 0) return day ? 'Clear and sunny' : 'Clear night';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3 || code === 45 || code === 48) return 'Cloudy';
  if (code >= 51 && code <= 57) return 'Light drizzle';
  return code >= 95 ? 'Thunderstorms' : 'Rain';
}
