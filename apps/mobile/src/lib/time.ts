import { manilaAt as at, manilaDate, manilaHour as hourOf } from '@kadao/core';

export { clockLabel } from '@kadao/core';

/** The rules are in packages/core manila.ts; here "now" is this device's clock. */
export const manilaToday = (now = Date.now()) => manilaDate(now);
export const manilaHour = (now = Date.now()) => hourOf(now);
export const manilaAt = (daysFromToday: number, hour: number, now = Date.now()) => at(daysFromToday, hour, now);

const pickupTimeFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Manila',
});

export const pickupTimeLabel = (ms: number) => `${pickupTimeFormat.format(ms)} (Manila time)`;

/** "Sat, Dec 12, 9:00 AM" in Manila time. */
export const whenLabel = (ms: number) => new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Every half hour from `from` up to (not including) `to`, as "HH:MM". */
export const halfHours = (from: number, to: number) =>
  Array.from({ length: (to - from) * 2 }, (_, i) => `${String(from + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
/** A future Manila wall-clock time within the ride pilot booking window. */
export function manilaPickupAt(day: string, time: string, now = Date.now()) {
  if (day !== manilaToday(now) && day !== manilaToday(now + 86_400_000)) return null;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const at = Date.parse(`${day}T${time}:00+08:00`);
  return at > now ? at : null;
}
