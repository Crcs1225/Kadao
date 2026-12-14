/**
 * Kadao Trusted (G-08, decided 2026-12-14): a Verified partner with at least 2 approved extra papers that have not
 * expired. Gold badge, first in lists, and "Recommended by Kadao" spots. It drops back to Verified on its own when
 * fewer than 2 are valid; owners are reminded 30, 7 and 1 days before a paper expires.
 */

export type TrustedKind = "resort" | "restaurant" | "guide" | "driver";

export type ExtraPaper =
  | "dot_accreditation" | "dti_sec" | "bir_2303" | "fire_safety" | "sanitary_permit"
  | "first_aid" | "nbi_clearance" | "nbi_police_clearance" | "marina_papers";

export const EXTRA_PAPER_LABEL: Record<ExtraPaper, string> = {
  dot_accreditation: "DOT accreditation",
  dti_sec: "DTI or SEC registration",
  bir_2303: "BIR certificate of registration (2303)",
  fire_safety: "Fire safety inspection certificate",
  sanitary_permit: "Sanitary permit",
  first_aid: "First aid or CPR certificate",
  nbi_clearance: "NBI clearance",
  nbi_police_clearance: "NBI or police clearance",
  marina_papers: "MARINA papers",
};

/** Which extra papers count for each kind of partner (boats are drivers). */
export const EXTRA_PAPERS: Record<TrustedKind, readonly ExtraPaper[]> = {
  resort: ["dot_accreditation", "dti_sec", "bir_2303", "fire_safety", "sanitary_permit"],
  restaurant: ["sanitary_permit", "dti_sec", "bir_2303", "fire_safety"],
  guide: ["dot_accreditation", "first_aid", "nbi_clearance"],
  driver: ["nbi_police_clearance", "marina_papers", "first_aid"],
};

export const TRUSTED_MIN_PAPERS = 2;

/**
 * The day Trusted ends, from the approved papers: with 2 or more different valid papers, the second-latest expiry
 * (after it, fewer than 2 are left). Null when fewer than 2 are valid today. Papers of another kind do not count.
 */
export function trustedUntil(kind: TrustedKind, papers: readonly { paper: string; expiresOn: string }[], today: string): string | null {
  const allowed = new Set<string>(EXTRA_PAPERS[kind]);
  const best = new Map<string, string>();
  for (const p of papers) {
    if (!allowed.has(p.paper) || p.expiresOn < today) continue;
    if ((best.get(p.paper) ?? "") < p.expiresOn) best.set(p.paper, p.expiresOn);
  }
  const ends = [...best.values()].sort().reverse();
  return ends.length >= TRUSTED_MIN_PAPERS ? ends[TRUSTED_MIN_PAPERS - 1]! : null;
}

/** Trusted today: Verified, and the papers still cover today. */
export const isTrusted = (verified: boolean, until: string | null | undefined, today: string) => verified && !!until && until >= today;
