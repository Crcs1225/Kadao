/** Asia/Manila is UTC+8 with no DST. All tenant-local times are computed here, never from the device timezone. */
const MANILA_OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const pickupTimeFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Manila',
});

export const pickupTimeLabel = (ms: number) => `${pickupTimeFormat.format(ms)} (Manila time)`;

/** "Sat, Dec 12, 9:00 AM" in Manila time. */
export const whenLabel = (ms: number) => new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Tenant-local date "YYYY-MM-DD". */
export const manilaToday = (now = Date.now()) => new Date(now + MANILA_OFFSET_MS).toISOString().slice(0, 10);

/** Instant for `hour`:00 Manila time, `daysFromToday` days from today (Manila calendar). */
export function manilaAt(daysFromToday: number, hour: number, now = Date.now()) {
  const d = new Date(now + MANILA_OFFSET_MS + daysFromToday * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour) - MANILA_OFFSET_MS;
}

/** Hour of day in Manila (for greetings). */
export const manilaHour = (now = Date.now()) => new Date(now + MANILA_OFFSET_MS).getUTCHours();

/** "18:30" as people say it: "6:30 PM". */
export function clockLabel(time: string) {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Every half hour from `from` up to (not including) `to`, as "HH:MM". */
export const halfHours = (from: number, to: number) =>
  Array.from({ length: (to - from) * 2 }, (_, i) => `${String(from + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
