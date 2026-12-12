/** Asia/Manila is UTC+8 with no DST. All tenant-local times are computed here, never from the device timezone. */
const MANILA_OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const pickupTimeFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Manila',
});

export const pickupTimeLabel = (ms: number) => `${pickupTimeFormat.format(ms)} (Manila time)`;

/** Tenant-local date "YYYY-MM-DD". */
export const manilaToday = (now = Date.now()) => new Date(now + MANILA_OFFSET_MS).toISOString().slice(0, 10);

/** Instant for `hour`:00 Manila time, `daysFromToday` days from today (Manila calendar). */
export function manilaAt(daysFromToday: number, hour: number, now = Date.now()) {
  const d = new Date(now + MANILA_OFFSET_MS + daysFromToday * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour) - MANILA_OFFSET_MS;
}

/** A future Manila wall-clock time within the ride pilot booking window. */
export function manilaPickupAt(day: string, time: string, now = Date.now()) {
  if (day !== manilaToday(now) && day !== manilaToday(now + DAY_MS)) return null;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const at = Date.parse(`${day}T${time}:00+08:00`);
  return at > now ? at : null;
}

/** Hour of day in Manila (for greetings). */
export const manilaHour = (now = Date.now()) => new Date(now + MANILA_OFFSET_MS).getUTCHours();
