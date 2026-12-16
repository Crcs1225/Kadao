/** Days ("YYYY-MM-DD") as people read them. Anything else is returned as it is. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "2026-12-16" → "Dec 16". With `year`: "Dec 16, 2026". */
export function dayText(day: string, year = false): string {
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) ?? [];
  const month = MONTHS[Number(m) - 1];
  return month ? `${month} ${Number(d)}${year ? `, ${y}` : ""}` : day;
}

/** Check-in to check-out: "Dec 16 to 18", or "Dec 30 to Jan 2" across months. */
export function dayRange(from: string, to: string): string {
  return from.slice(0, 7) === to.slice(0, 7) && dayText(to) !== to ? `${dayText(from)} to ${Number(to.slice(8))}` : `${dayText(from)} to ${dayText(to)}`;
}

/** "1 guest", "2 guests"; `many` for words that do not just add an s. */
export const countOf = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
