"use client";

import { api } from "@kadao/backend/api";
import { TrustedBadge } from "@/components/ui/trusted-badge";
import { usePaginatedQuery, useQuery } from "convex/react";
import { BadgeCheck, Banknote, Car, Hash, Map as MapIcon, Phone, ShieldAlert, Star, UserCheck, Wallet } from "lucide-react";
import Link from "next/link";

import { LoadOlder } from "@/features/tourist/tourist-ui";
import { pesoExact } from "@/lib/format";
import { HeartButton } from "@/features/favorites/heart-button";

import { AppNote, Band, PageHero, TENANT } from "./site-parts";
import { Loading } from "@/components/ui/loading";

const GETTING_AROUND = [
  {
    icon: Car,
    title: "Ride privately",
    body: "Book a private tricycle in Kadao at least two hours ahead. You see the full price first and pay online; the driver takes no other passengers.",
  },
  {
    icon: Banknote,
    title: "Know the price first",
    body: "Kadao sets one price per kilometre for everyone. You see the full price before you book, and a booked ride keeps that price.",
  },
  {
    icon: Wallet,
    title: "Pay online, no cash",
    body: "You pay the whole ride with GCash or Maya when you book, so there is no haggling or change to count. Cancel in time and it goes back to your GCash or Maya (or to Kadao credit, if you prefer).",
  },
  {
    icon: Hash,
    title: "Show your trip code",
    body: "Your driver starts the trip only with your code. If the code does not match, it is not your driver.",
  },
] as const;

const TOURS = [
  { icon: MapIcon, title: "Plan the stops", body: "Suggested routes bundle several spots in one half-day or whole-day ride with one driver. See them on the Discover page." },
  { icon: UserCheck, title: "Extra time is your call", body: "If you want to stay longer, your driver asks in the app. Nothing extra is charged unless you confirm the amount." },
] as const;

/** Public travel guide: how to get around and stay safe, with the tenant's emergency numbers. */
export function GuidesPage() {
  const numbers = useQuery(api.catalog.emergencyNumbers, { tenantSlug: TENANT });
  const confirmed = numbers?.filter((n) => n.verified) ?? [];
  const pending = numbers?.filter((n) => !n.verified) ?? [];

  return (
    <>
      <PageHero eyebrow="Guides" title="Local guides and" accent="travel tips.">
        Book an LGU-certified local guide for the day, and read our short guide to rides, tours and staying safe in town.
      </PageHero>

      <LocalGuides />

      <Band title="Getting around">
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {GETTING_AROUND.map((g) => (
            <GuideCard key={g.title} {...g} />
          ))}
        </ul>
      </Band>

      <Band tint="bg-transparent" title="Tours">
        <ul className="grid gap-6 sm:grid-cols-2">
          {TOURS.map((g) => (
            <GuideCard key={g.title} {...g} glass />
          ))}
        </ul>
      </Band>

      <Band id="safety" title="Staying safe" intro="Every trip in the Kadao app has an SOS button: share your location with anyone in one tap, or call an emergency number.">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-[2rem] border border-danger/20 bg-danger-soft p-7">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-bold text-danger">
              <ShieldAlert size={20} aria-hidden /> Emergency numbers
            </h3>
            {numbers === undefined ? (
              <Loading />
            ) : (
              <ul className="space-y-3">
                {confirmed.map((n) => (
                  <li key={n.label} className="flex items-center justify-between gap-4 rounded-2xl bg-white p-4">
                    <span className="font-semibold text-ink">{n.label}</span>
                    <a href={`tel:${n.number}`} className="flex min-h-11 items-center gap-2 rounded-full bg-danger px-4 font-bold text-white">
                      <Phone size={16} aria-hidden /> {n.number}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {pending.length > 0 ? (
              <p className="mt-4 text-sm text-muted">
                Local numbers ({pending.map((n) => n.label).join(", ")}) are being confirmed with the town and will be listed here and in the app once checked.
              </p>
            ) : null}
          </div>
          <div className="rounded-[2rem] border border-line bg-cream p-7">
            <h3 className="mb-4 text-lg font-bold text-ink">If something goes wrong</h3>
            <ul className="space-y-3 text-muted">
              <li>• Use SOS in the app to share your exact location by text or chat.</li>
              <li>• After a trip, report a problem from the trip screen. Serious reports pause the driver until the admin reviews them.</li>
              <li>• Only rate and report trips you actually took: ratings come from completed trips only.</li>
            </ul>
          </div>
        </div>
      </Band>

      <AppNote />
    </>
  );
}

/** P2-01: verified guides with a valid certificate, best rated first. */
function LocalGuides() {
  const { results, status, loadMore } = usePaginatedQuery(api.guides.directory, { tenantSlug: TENANT }, { initialNumItems: 15 });
  const guides = [...results].sort((a, b) => b.rating - a.rating);
  return (
    <Band id="local-guides" title="Local guides" intro="Every guide here holds a valid LGU tourism certificate checked by the Kadao admin. You pay the guide in cash on the day.">
      {status === "LoadingFirstPage" ? (
        <Loading label="Loading guides…" />
      ) : guides.length === 0 ? (
        <p className="text-muted">{status === "Exhausted" ? "No guides are available right now." : "No guides in the results loaded so far."}</p>
      ) : (
        <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {guides.map((g) => (
            <li key={g._id} className="relative">
              <HeartButton kind="guide" targetId={g._id} name={g.name} className="absolute top-4 right-4 z-10" />
              <Link href={`/guides/${g._id}`} className="block h-full rounded-[2rem] border border-line bg-white p-7 shadow-soft transition hover:-translate-y-1 hover:ring-1 hover:ring-primary/30">
                <span className="flex items-center gap-3">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-accent text-lg font-extrabold text-white">{g.name.slice(0, 1)}</span>
                  <span>
                    <span className="block text-lg font-bold text-ink">{g.name}{g.trusted ? <TrustedBadge className="ml-2" /> : null}</span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-success">
                      <BadgeCheck size={12} aria-hidden /> LGU-certified
                    </span>
                  </span>
                </span>
                <span className="mt-4 line-clamp-3 block text-sm text-muted">{g.bio}</span>
                <span className="mt-4 flex flex-wrap gap-2">
                  {g.specialties.slice(0, 3).map((s) => (
                    <span key={s} className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{s}</span>
                  ))}
                </span>
                <span className="mt-5 flex items-center justify-between text-sm">
                  <span className="font-bold text-ink">From {pesoExact(g.rates.hourly)}/hour</span>
                  {g.ratingCount > 0 ? (
                    <span className="flex items-center gap-1 text-muted">
                      <Star size={14} className="fill-star text-star" aria-hidden /> {g.rating.toFixed(1)}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(15)} label="Show more guides" />
    </Band>
  );
}

function GuideCard({ icon: Icon, title, body, glass }: { icon: typeof Car; title: string; body: string; glass?: boolean }) {
  return (
    <li className={`rounded-[2rem] p-7 ${glass ? "border border-white/40 bg-white/75 backdrop-blur-md" : "bg-cream"}`}>
      <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-white shadow-sm">
        <Icon size={24} className="text-primary" aria-hidden />
      </span>
      <h3 className="mb-2 text-lg font-bold text-ink">{title}</h3>
      <p className="text-muted">{body}</p>
    </li>
  );
}
