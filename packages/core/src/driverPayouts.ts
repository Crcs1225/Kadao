import type { Centavos } from "./money";

/**
 * Weekly driver payouts (P1-16, Q14 decided 2026-12-09): a pay week runs Monday 00:00 to Sunday
 * 24:00 Philippine time. Kadao pays a finished week on the Monday after it (payday); trips of the
 * week still running wait for the next payday. Pure rules; the backend applies them to bookings.
 */

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Start (Monday 00:00 Manila, as epoch ms) of the pay week that contains `at`. */
export function payWeekStart(at: number): number {
  const local = at + MANILA_OFFSET_MS;
  const dayStart = Math.floor(local / DAY_MS) * DAY_MS;
  // 1970-01-01 was a Thursday: (days + 3) % 7 is 0 on Mondays.
  const weekday = (Math.floor(local / DAY_MS) + 3) % 7;
  return dayStart - weekday * DAY_MS - MANILA_OFFSET_MS;
}

/** The next payday after `now`: the Monday that closes the current pay week. */
export const nextPayday = (now: number): number => payWeekStart(now) + WEEK_MS;

export interface PayoutTrip {
  /** When the trip was finished (or cancelled late), epoch ms. */
  at: number;
  amount: Centavos;
  settled: boolean;
}

export interface PayoutSplit {
  /** Unsettled pay from finished weeks: what the admin pays on payday. */
  due: Centavos;
  dueTrips: number;
  /** Unsettled pay from the week still running: paid next payday. */
  upcoming: Centavos;
  upcomingTrips: number;
  /** Already paid. */
  settled: Centavos;
}

/** Split a driver's trips into paid, due now (finished weeks) and next week's. Σ = everything earned. */
export function splitPayouts(trips: readonly PayoutTrip[], now: number): PayoutSplit {
  const cutoff = payWeekStart(now);
  const out: PayoutSplit = { due: 0, dueTrips: 0, upcoming: 0, upcomingTrips: 0, settled: 0 };
  for (const t of trips) {
    if (t.amount <= 0) continue;
    if (t.settled) out.settled += t.amount;
    else if (t.at < cutoff) { out.due += t.amount; out.dueTrips++; }
    else { out.upcoming += t.amount; out.upcomingTrips++; }
  }
  return out;
}

/** Is this unsettled trip in a finished pay week (so it belongs to the payout made now)? */
export const isDueForPayout = (at: number, now: number): boolean => at < payWeekStart(now);
