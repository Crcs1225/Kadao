"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import Link from "next/link";

import { dashboardCard } from "@/components/ui/dashboard";
import { VerifiedBadge } from "@/components/ui/verified-badge";

/** One thing to set up: from the Verified rules, or (as `extra`) from the page's own setup list. */
type SetupItem = { id: string; label: string; done: boolean; detail?: string };

/** The blue badge next to the partner's name, once their papers are checked and current. */
export function MyVerifiedBadge() {
  const c = useQuery(api.verification.mine, {});
  return c?.verified ? <VerifiedBadge /> : null;
}

/**
 * G-06: everything left to set up, in one card: the papers for the blue Verified badge (bookings and orders
 * work without it since 2026-12-17), then the page's own steps in `extra`. Done steps go on one line, and the
 * card disappears when nothing is left. `links` maps an item id to its page.
 */
export function VerificationChecklist({ links, extra = [] }: { links: Record<string, string>; extra?: SetupItem[] }) {
  const c = useQuery(api.verification.mine, {});
  if (c === undefined) return null;
  const items: SetupItem[] = [...(c?.items ?? []), ...extra];
  const done = items.filter((i) => i.done);
  const left = items.filter((i) => !i.done);
  if (!left.length) return null;
  const needsPapers = c !== null && !c.verified;
  return (
    <section aria-labelledby="verify-title" className={`${dashboardCard} p-5 sm:p-6`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="verify-title" className="text-lg font-bold text-ink">{needsPapers ? "Get verified" : "Finish your setup"}</h2>
        <span className="shrink-0 text-sm font-semibold text-primary">{done.length} of {items.length} done</span>
      </div>
      <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-primary-soft">
        <div className="h-full rounded-full bg-primary" style={{ width: `${(done.length / items.length) * 100}%` }} />
      </div>
      {needsPapers ? <p className="mt-3 text-sm text-muted">Guests can already find and book you. The blue Verified badge shows once your papers are on file and current.</p> : null}
      <ul className="mt-3 space-y-1">
        {left.map((i) => {
          const href = links[i.id];
          const body = (
            <>
              <Circle size={18} className="shrink-0 text-faint" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-ink">{i.label}</span>
                {i.detail ? <span className={`block text-xs ${i.detail.startsWith("Expired") || i.detail.includes(": Expired") ? "text-danger" : "text-muted"}`}>{i.detail}</span> : null}
              </span>
              <span className="sr-only">(to do)</span>
              {href ? <ChevronRight size={16} className="shrink-0 text-faint" aria-hidden /> : null}
            </>
          );
          return (
            <li key={i.id}>
              {href ? <Link href={href} className="-mx-2 flex min-h-11 items-center gap-3 rounded-xl px-2 py-1 text-sm hover:bg-cream">{body}</Link> : <div className="flex min-h-11 items-center gap-3 py-1 text-sm">{body}</div>}
            </li>
          );
        })}
      </ul>
      {done.length ? (
        <p className="mt-3 flex items-start gap-3 border-t border-line pt-3 text-xs text-muted">
          <CheckCircle2 size={16} className="mt-px shrink-0 text-success" aria-hidden />
          <span>Done: {done.map((i) => i.label).join(", ")}</span>
        </p>
      ) : null}
    </section>
  );
}
