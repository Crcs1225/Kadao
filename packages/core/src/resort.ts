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
export function rankResorts<T extends { tier: VerificationTier; rating: number }>(resorts: T[]): T[] {
  return [...resorts].sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || b.rating - a.rating);
}
