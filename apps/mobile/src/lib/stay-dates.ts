const DAY_MS = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
export const nightsBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** `choosingEnd`: the check-in was just tapped, so the next later day is the check-out. */
export type StayDates = { checkIn: string; nights: number; choosingEnd: boolean };

/** Whether a stay from `checkIn` can end on `day`: every night before it is free. The last day itself may be full. */
export const canEndOn = (checkIn: string, day: string, full: ReadonlySet<string>, maxNights: number) => {
  const n = nightsBetween(checkIn, day);
  if (n < 1 || n > maxNights) return false;
  for (let i = 0; i < n; i++) if (full.has(addDays(checkIn, i))) return false;
  return true;
};

/** Two taps choose a stay: check-in (one night until told otherwise), then check-out. A day that cannot be the check-out starts again. */
export function tapStayDay(now: StayDates, day: string, full: ReadonlySet<string>, maxNights: number): StayDates {
  if (now.choosingEnd && canEndOn(now.checkIn, day, full, maxNights)) return { checkIn: now.checkIn, nights: nightsBetween(now.checkIn, day), choosingEnd: false };
  return full.has(day) ? now : { checkIn: day, nights: 1, choosingEnd: true };
}
