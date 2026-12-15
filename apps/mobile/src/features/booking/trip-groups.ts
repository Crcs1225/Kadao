import { addDays, manilaDate } from '@kadao/core';

type Timed = { at: number };
export type Group<T> = { key: string; label: string; rows: T[] };

const dayFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', hour12: true });

/** "6:30 PM" in Manila time. */
export const timeLabel = (ms: number) => timeFormat.format(ms).toUpperCase();

function group<T extends Timed>(rows: T[], keyOf: (row: T) => string, labelOf: (row: T, key: string) => string): Group<T>[] {
  const groups = new Map<string, Group<T>>();
  for (const row of rows) {
    const key = keyOf(row);
    const found = groups.get(key);
    if (found) found.rows.push(row);
    else groups.set(key, { key, label: labelOf(row, key), rows: [row] });
  }
  return [...groups.values()];
}

/** Upcoming bookings by Manila day, soonest first: "Today", "Tomorrow", then "Sat, Dec 19". */
export function byDay<T extends Timed>(rows: T[], today: string): Group<T>[] {
  return group([...rows].sort((a, b) => a.at - b.at), (r) => manilaDate(r.at),
    (r, day) => (day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : dayFormat.format(r.at)));
}

/** Past bookings by Manila month, newest first: "December 2026". */
export function byMonth<T extends Timed>(rows: T[]): Group<T>[] {
  return group([...rows].sort((a, b) => b.at - a.at), (r) => manilaDate(r.at).slice(0, 7), (r) => monthFormat.format(r.at));
}
