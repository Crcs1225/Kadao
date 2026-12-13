import { BadgeCheck } from "lucide-react";

/** G-06: the blue Verified badge. Kadao checked the partner's papers and they are current. */
export function VerifiedBadge({ className = "" }: { className?: string }) {
  return (
    <span title="Kadao checked this business's papers" className={`inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 align-middle text-xs font-bold text-primary ${className}`}>
      <BadgeCheck size={14} aria-hidden />Verified
    </span>
  );
}
