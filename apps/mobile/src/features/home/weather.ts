export type WeatherHour = { at: number; temp: number; code: number; day: boolean };
export type Weather = { at: number; temp: number; code: number; day: boolean; hours: WeatherHour[] };

/** Saved weather older than this says nothing about now. */
const KEEP_MS = 12 * 3_600_000;
/** From this age on, the time of the saved weather is shown with it. */
export const OLD_MS = 90 * 60_000;

/** Open-Meteo: free, no key, open data. Times come in Manila time. */
export const weatherUrl = (lat: number, lng: number) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day&forecast_hours=12&timezone=Asia%2FManila`;

type Answer = {
  current?: { temperature_2m: number; weather_code: number; is_day: number };
  hourly?: { time: string[]; temperature_2m: number[]; weather_code: number[]; is_day: number[] };
};

export function readWeather(answer: unknown, now: number): Weather | null {
  const { current, hourly } = (answer ?? {}) as Answer;
  if (typeof current?.temperature_2m !== 'number' || !hourly) return null;
  return {
    at: now,
    temp: Math.round(current.temperature_2m),
    code: current.weather_code,
    day: current.is_day === 1,
    hours: hourly.time.map((time, i) => ({
      at: Date.parse(`${time}:00+08:00`),
      temp: Math.round(hourly.temperature_2m[i]!),
      code: hourly.weather_code[i]!,
      day: hourly.is_day[i] === 1,
    })),
  };
}

export const stillUseful = (w: Weather | null, now: number) => (w && now - w.at < KEEP_MS && now >= w.at ? w : null);

export const nextHours = (w: Weather, now: number) => w.hours.filter((h) => h.at > now).slice(0, 6);

/** WMO weather codes: what to call them. The same clear sky is not sunny at night. */
export function skyLabel(code: number, day: boolean) {
  if (code === 0) return day ? 'Clear and sunny' : 'Clear night';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3 || code === 45 || code === 48) return 'Cloudy';
  if (code >= 51 && code <= 57) return 'Light drizzle';
  return code >= 95 ? 'Thunderstorms' : 'Rain';
}
