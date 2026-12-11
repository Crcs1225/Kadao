import { PARTNER_STRIKES, partnerNeedsReview } from "@kadao/core";

/** How often a partner cancelled or did not answer lately (core reliability.ts); nothing when there were none. */
export function StrikeNote({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className={`block text-xs font-semibold ${partnerNeedsReview(count) ? "text-danger" : "text-warning"}`}>
      {count} cancelled or unanswered in {PARTNER_STRIKES.days} days{partnerNeedsReview(count) ? " · review" : ""}
    </span>
  );
}
