export type VerificationTier = "verified" | "pending" | "unverified";

export interface BusinessPermit {
  status: "on_file" | "in_process";
  /** ISO date (YYYY-MM-DD). */
  expiresOn: string | null;
}

/**
 * verified: valid permit on file — ranked first, online booking allowed.
 * pending: permit in process, missing expiry or lapsed — inquiry only.
 * unverified: no permit information — inquiry only.
 */
export function verificationTier(permit: BusinessPermit | null, today: string): VerificationTier {
  if (!permit) return "unverified";
  if (permit.status === "on_file" && permit.expiresOn !== null && permit.expiresOn >= today) return "verified";
  return "pending";
}

export const canBookOnline = (tier: VerificationTier): boolean => tier === "verified";

const TIER_RANK: Record<VerificationTier, number> = { verified: 0, pending: 1, unverified: 2 };

/** Ranking: verification tier first, then guest rating. */
export function rankResorts<T extends { tier: VerificationTier; rating: number; trusted?: boolean }>(resorts: T[]): T[] {
  // Kadao Trusted first (G-08), then by verification tier and rating.
  return [...resorts].sort((a, b) => Number(!!b.trusted) - Number(!!a.trusted) || TIER_RANK[a.tier] - TIER_RANK[b.tier] || b.rating - a.rating);
}

// ───────────────────────── permit reminders (P1-13 AC6) ─────────────────────────

/** Days before a permit's expiry on which the owner is reminded to renew. */
export const PERMIT_REMINDER_DAYS = [30, 7, 1] as const;

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/**
 * Which permit notice is due today, if any: a reminder 30, 7 or 1 days before `expiresOn`, or
 * "expired" on the first day after it (when the tier drops to pending and online booking stops).
 */
export function permitNoticeDue(expiresOn: string, today: string): 30 | 7 | 1 | "expired" | null {
  const left = dayNumber(expiresOn) - dayNumber(today);
  if (left === -1) return "expired";
  return (PERMIT_REMINDER_DAYS as readonly number[]).includes(left) ? (left as 30 | 7 | 1) : null;
}

// ───────────────────────── room calendar ─────────────────────────

/**
 * Units of a room still free on a night: its units minus confirmed stays and nights the owner
 * closed (maintenance, private use). Never below zero.
 */
export const freeUnits = (units: number, booked: number, closed: number) => Math.max(0, units - booked - closed);

/** The owner can close at most the units that are not already booked, on every night of the range. */
export const canCloseUnits = (nights: readonly { units: number; booked: number; closed: number }[], units: number) =>
  Number.isInteger(units) && units >= 1 && nights.every((n) => n.booked + n.closed + units <= n.units);
