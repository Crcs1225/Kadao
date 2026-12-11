/**
 * Dates and times in the town (Asia/Manila: UTC+8, no daylight saving). Everything shown or compared as a local day
 * or hour goes through here, never through the device's time zone. Instants are milliseconds; days "YYYY-MM-DD";
 * times of day "HH:MM".
 */
const OFFSET_MS = 8 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** The local day of an instant. */
export const manilaDate = (ms: number): string => new Date(ms + OFFSET_MS).toISOString().slice(0, 10);

/** The local hour (0 to 23) of an instant. */
export const manilaHour = (ms: number): number => new Date(ms + OFFSET_MS).getUTCHours();

/** The instant of `hour`:00, `days` days after the local day of `now`. */
export const manilaAt = (days: number, hour: number, now: number): number => Date.parse(manilaDate(now + days * DAY_MS)) + hour * 3_600_000 - OFFSET_MS;

/** The instant of a local day ("YYYY-MM-DD") at a local time ("HH:MM"). */
export const manilaInstant = (day: string, time: string): number => Date.parse(`${day}T${time}:00+08:00`);

export const addDays = (day: string, n: number): string => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

/** "18:30" as people say it: "6:30 PM". */
export function clockLabel(time: string): string {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
