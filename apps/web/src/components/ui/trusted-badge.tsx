import { Award } from "lucide-react";

/** G-08: the gold Kadao Trusted badge. Verified, plus 2 extra papers Kadao checked that are current. */
export function TrustedBadge({ className = "" }: { className?: string }) {
  return (
    <span title="Verified, with extra papers Kadao checked" className={`inline-flex items-center gap-1 rounded-full bg-star/25 px-2 py-0.5 align-middle text-xs font-bold text-ink ${className}`}>
      <Award size={14} className="text-amber-600" aria-hidden />Kadao Trusted
    </span>
  );
}
