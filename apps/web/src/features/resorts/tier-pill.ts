/** Pill label and tone for a resort permit tier (D-08); used by the admin, LGU and resort consoles. */
export const TIER_PILL = {
  verified: { label: "Verified", tone: "success" },
  pending: { label: "Permit pending", tone: "warning" },
  unverified: { label: "Unverified", tone: "neutral" },
} as const;
