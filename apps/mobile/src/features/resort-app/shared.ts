/** YYYY-MM-DD plus `n` days (dates are calendar days, no time zone). */
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const shortDay = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-PH', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
export const PICKUP_STATUS: Record<string, string> = {
  offering: 'Finding a driver',
  accepted: 'Driver on the way',
  in_progress: 'On the way to you',
  completed: 'Arrived',
  cancelled: 'Cancelled',
};
