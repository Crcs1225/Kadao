"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { BadgeCheck, Building2, Car, Clock3, FileQuestion, MessageCircle } from "lucide-react";

import { manilaToday } from "@/lib/format";

import { AppNote, Band, PageHero, TENANT } from "./site-parts";

const TIERS = {
  verified: { label: "Verified", pill: "bg-success-soft text-success", icon: BadgeCheck, body: "A business permit is on file with Kadao and not expired. You can request a booking in the app; the resort confirms or declines." },
  pending: { label: "Permit pending", pill: "bg-warning-soft text-warning", icon: Clock3, body: "The resort says its permit is being processed. You can send an inquiry, but not book through Kadao yet." },
  unverified: { label: "Unverified", pill: "bg-cream text-muted", icon: FileQuestion, body: "No permit on file. Kadao lists it so you know it exists. Inquiries only." },
} as const;

/** Public Resorts page: every listing with its permit tier, verified first. */
export function ResortsPage() {
  const resorts = useQuery(api.catalog.resorts, { tenantSlug: TENANT, onDate: manilaToday() });

  return (
    <>
      <PageHero eyebrow="Resorts in Bolinao" title="Stay somewhere you" accent="can check.">
        Each resort shows whether its business permit is verified, pending or not on file. Verified resorts take booking requests in the Kadao app, and they can book a TODA pick-up for you
        on your check-in day.
      </PageHero>

      <Band title="Resorts on Kadao" intro="Verified resorts come first. Payment for the stay is between you and the resort.">
        {resorts === undefined ? (
          <p className="text-muted">Loading resorts…</p>
        ) : resorts.length === 0 ? (
          <p className="text-muted">No resorts are listed yet.</p>
        ) : (
          <ul className="grid gap-6 md:grid-cols-2">
            {resorts.map((r) => {
              const tier = TIERS[r.tier];
              return (
                <li key={r._id} className="flex gap-5 rounded-[2rem] border border-line bg-white p-6 shadow-soft">
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-pink/60">
                    <Building2 size={26} className="text-primary" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-ink">{r.name}</h3>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${tier.pill}`}>
                        <tier.icon size={12} aria-hidden /> {tier.label}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-muted">{r.description}</p>
                    <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-primary">
                      {r.canBookOnline ? (
                        <>
                          <BadgeCheck size={16} aria-hidden /> Request a booking in the app
                        </>
                      ) : (
                        <>
                          <MessageCircle size={16} aria-hidden /> Send an inquiry in the app
                        </>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Band>

      <Band tint="bg-transparent" title="What the labels mean">
        <ul className="grid gap-6 md:grid-cols-3">
          {Object.values(TIERS).map((t) => (
            <li key={t.label} className="rounded-[2rem] border border-white/40 bg-white/75 p-7 backdrop-blur-md">
              <span className={`mb-4 inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-bold ${t.pill}`}>
                <t.icon size={14} aria-hidden /> {t.label}
              </span>
              <p className="text-muted">{t.body}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 flex items-start gap-3 rounded-[2rem] bg-primary-soft p-6 text-sm text-ink">
          <Car size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden />
          Staying at a verified resort? On your check-in day the resort can request a TODA pick-up for you from the Poblacion terminal. The resort pays the booking fee; you pay
          the fare in cash.
        </p>
      </Band>

      <AppNote />
    </>
  );
}
