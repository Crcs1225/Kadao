/** Tenant-local (Asia/Manila) date, YYYY-MM-DD. Queries take it as an argument (they cannot read the clock). */
export const manilaToday = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

export const peso = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Asia/Manila is UTC+8 with no DST: tenant-local times are computed here, never from the browser's timezone. */
const MANILA_OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

/** Instant for `hour`:00 Manila time, `daysFromToday` days from today (Manila calendar). */
export function manilaAt(daysFromToday: number, hour: number, now = Date.now()) {
  const d = new Date(now + MANILA_OFFSET_MS + daysFromToday * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour) - MANILA_OFFSET_MS;
}

/** Tenant-local date "YYYY-MM-DD" of an instant. */
export const manilaDate = (ms: number) => new Date(ms + MANILA_OFFSET_MS).toISOString().slice(0, 10);

/** Hour of day in Manila (for greetings). */
export const manilaHour = (now = Date.now()) => new Date(now + MANILA_OFFSET_MS).getUTCHours();

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
export const manilaDateTime = (ms: number) => dateTime.format(ms);

/** Always two decimals, as in the designs (₱60.00). */
export const pesoExact = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
