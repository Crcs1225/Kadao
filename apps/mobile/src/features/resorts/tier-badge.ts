/** Labels for resort permit tiers (D-08). Travellers see no label on a place without a permit (decided 2026-12-16). */
export const TIER_BADGE = {
  verified: { label: 'Verified', tone: 'success' },
  pending: { label: 'Permit pending', tone: 'warning' },
  unverified: null,
} as const;
