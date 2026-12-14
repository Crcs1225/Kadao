"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { BadgeCheck, CheckCircle2, Circle } from "lucide-react";
import Link from "next/link";

import { dashboardCard } from "@/components/ui/dashboard";

/**
 * G-06 "Get verified": the papers for the blue Verified badge (until then the listing shows and takes inquiries, but no
 * online bookings or orders), then the rest of the setup. `links` maps an item id to its page.
 */
export function VerificationChecklist({ links }: { links: Record<string, string> }) {
  const c = useQuery(api.verification.mine, {});
  if (!c) return null;
  if (c.verified && c.items.every((i) => i.done)) {
    return (
      <section aria-label="Verified" className={`${dashboardCard} flex items-center gap-3 p-5 sm:p-6`}>
        <BadgeCheck size={28} className="shrink-0 text-primary" aria-hidden />
        <div>
          <h2 className="text-lg font-bold text-ink">Verified on Kadao</h2>
          <p className="text-sm text-muted">Guests see the blue badge and can book online. Keep your papers current.</p>
        </div>
      </section>
    );
  }
  const done = c.items.filter((i) => i.done).length;
  return (
    <section aria-labelledby="verify-title" className={`${dashboardCard} p-5 sm:p-6`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="verify-title" className="text-lg font-bold text-ink">{c.verified ? "Verified: finish your setup" : "Get verified"}</h2>
        <span className="text-sm font-semibold text-primary">{done} of {c.items.length}</span>
      </div>
      <p className="mt-1 text-sm text-muted">{c.verified
        ? "Guests see the blue badge. Finish these so guests can book everything and you get paid."
        : "Pending: guests can find you and send inquiries. The blue Verified badge and online booking start once your papers are on file and current."}</p>
      <ul className="mt-3 space-y-1">
        {c.items.map((i) => {
          const body = (
            <>
              {i.done ? <CheckCircle2 size={18} className="shrink-0 text-success" aria-hidden /> : <Circle size={18} className="shrink-0 text-faint" aria-hidden />}
              <span className="min-w-0">
                <span className={i.done ? "text-muted" : "font-semibold text-ink"}>{i.label}</span>
                {i.detail ? <span className={`block text-xs ${i.detail.startsWith("Expired") || i.detail.includes(": Expired") ? "text-danger" : "text-muted"}`}>{i.detail}</span> : null}
              </span>
              <span className="sr-only">{i.done ? "(done)" : "(to do)"}</span>
            </>
          );
          const href = links[i.id];
          return (
            <li key={i.id}>
              {href ? <Link href={href} className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1 text-sm hover:bg-cream">{body}</Link> : <div className="flex min-h-11 items-center gap-3 px-2 py-1 text-sm">{body}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
