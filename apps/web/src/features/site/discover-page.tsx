"use client";

import { RecommendedByKadao } from "./recommended";
import { api } from "@kadao/backend/api";
import { formatPeso, TRIP_LABEL } from "@kadao/core";
import Link from "next/link";
import { useQuery } from "convex/react";
import { Clock, Droplets, Landmark, Mountain, Ship, Store, Ticket, Timer, Waves, type LucideIcon } from "lucide-react";

import { manilaToday } from "@/lib/format";

import { AppNote, Band, PageHero, TENANT } from "./site-parts";
import { Loading } from "@/components/ui/loading";

const CATEGORY: Record<string, { icon: LucideIcon; label: string; tint: string }> = {
  beach: { icon: Waves, label: "Beach", tint: "from-primary to-accent" },
  falls: { icon: Droplets, label: "Falls", tint: "from-[#38bdf8] to-primary" },
  landmark: { icon: Landmark, label: "Landmark", tint: "from-accent to-pink" },
  cave: { icon: Mountain, label: "Cave", tint: "from-[#818cf8] to-accent" },
  town: { icon: Store, label: "Town", tint: "from-pink to-[#fbcfe8]" },
};

/** Public Discover page: spots with the price of a private ride to each, and the suggested day-ride routes. */
export function DiscoverPage() {
  const onDate = manilaToday();
  const spots = useQuery(api.catalog.spots, { tenantSlug: TENANT });
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug: TENANT });
  const prices = useQuery(api.rideRates.priceList, launch?.services?.rides !== false ? { tenantSlug: TENANT } : "skip");
  const tours = useQuery(api.catalog.tours, launch?.settingsReady && launch.services?.rides !== false ? { tenantSlug: TENANT, onDate } : "skip");
  const fareOf = new Map(prices?.prices.map((p) => [p.id, p.fare]));

  return (
    <>
      <PageHero eyebrow="Discover Bolinao" title="Beaches, falls and caves," accent="one ride away.">
        Find places to visit around Bolinao and check the price of a private ride from the town center.
      </PageHero>

      <RecommendedByKadao />

      <Band title="Places to go" intro="Prices are for a private one-way tricycle from the town center, at Kadao's set rate. Book two-way, half-day or whole-day in the app.">
        {spots === undefined ? (
          <Loading label="Loading places…" />
        ) : spots.length === 0 ? (
          <p className="text-sm text-muted">Destination listings are being prepared.</p>
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {spots.map((s) => {
              const c = CATEGORY[s.category] ?? CATEGORY.town!;
              const fare = fareOf.get(s.slug);
              return (
                <li key={s.slug} className="flex flex-col overflow-hidden rounded-[2rem] border border-line bg-white shadow-soft">
                  <div className={`flex h-36 items-end justify-between bg-gradient-to-br p-5 ${c.tint}`}>
                    <span className="flex size-14 items-center justify-center rounded-2xl bg-white/90">
                      <c.icon size={28} className="text-primary" aria-hidden />
                    </span>
                    <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold uppercase tracking-wider text-ink">{c.label}</span>
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <h3 className="text-xl font-bold text-ink">{s.name}</h3>
                    <p className="mt-1 font-medium text-primary">{s.tagline}</p>
                    <p className="mt-3 flex-1 text-sm text-muted">{s.description}</p>
                    <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-2xl bg-cream p-3">
                        <dt className="text-[10px] font-bold uppercase tracking-widest text-muted">Ride from</dt>
                        <dd className="mt-1 font-bold text-ink">{fare !== undefined ? formatPeso(fare) : "—"}</dd>
                      </div>
                      <div className="rounded-2xl bg-cream p-3">
                        <dt className="text-[10px] font-bold uppercase tracking-widest text-muted">Entrance</dt>
                        <dd className="mt-1 font-bold text-ink">{/* entryFee is stored in whole pesos */ s.entryFee === null ? "None listed" : formatPeso(s.entryFee * 100)}</dd>
                      </div>
                      <div className="col-span-2 flex items-center gap-2 text-muted">
                        <Clock size={14} aria-hidden /> {s.openHours}
                      </div>
                    </dl>
                    {s.boat ? (
                      <Link href={`/dashboard/book?vehicle=boat&to=${s.slug}`} className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-white">
                        <Ship size={16} aria-hidden /> Boat trip from {s.boat.landing}: {formatPeso(s.boat.fare)}
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Band>

      <Band id="tours" tint="bg-transparent" title="Suggested routes" intro="Book a tricycle by the half or whole day and your driver takes you around these stops. The day ride is paid online, at Kadao's set price.">
        {launch?.services?.rides === false ? (
          <p className="text-sm text-muted">Day rides are coming soon.</p>
        ) : launch?.settingsReady === false ? (
          <p className="text-sm text-muted"><Link href="/dashboard/book?trip=whole_day" className="font-semibold text-primary">Choose a half or whole day ride</Link> and we will remind you when it is available.</p>
        ) : tours === undefined ? (
          <Loading label="Loading routes…" />
        ) : tours.length === 0 ? (
          <p className="text-sm text-muted">No suggested routes are listed yet.</p>
        ) : (
          <ul className="grid gap-6 lg:grid-cols-3">
            {tours.map((t) => (
              <li key={t._id} className="flex flex-col rounded-[2rem] border border-white/40 bg-white/75 p-7 shadow-soft backdrop-blur-md">
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  {t.tag ? <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{t.tag}</span> : null}
                  <span className="flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-bold text-muted">
                    <Timer size={12} aria-hidden /> {t.durationHours} hours
                  </span>
                </div>
                <h3 className="text-xl font-bold text-ink">{t.name}</h3>
                <ol className="mt-4 flex-1 space-y-2 text-sm text-muted">
                  {t.stopNames.map((stop, i) => (
                    <li key={stop} className="flex items-center gap-3">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{i + 1}</span>
                      {stop}
                    </li>
                  ))}
                </ol>
                <p className="mt-6 flex items-start gap-2 text-sm text-muted">
                  <Ticket size={14} className="mt-0.5 shrink-0" aria-hidden />
                  Fits a {TRIP_LABEL[t.trip].toLowerCase()} ride{prices ? ` by ${prices.vehicle}: ${formatPeso(t.trip === "half_day" ? prices.halfDay : prices.wholeDay)}, paid online` : ""}.
                </p>
                {t.boat ? (
                  <Link href={`/dashboard/book?vehicle=boat&trip=${t.trip}&route=${t._id}`} className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-white">
                    <Ship size={16} aria-hidden /> Book by boat: {formatPeso(t.boat.fare)}
                  </Link>
                ) : null}
                <Link href={`/dashboard/book?trip=${t.trip}&route=${t._id}`} className={`${t.boat ? "mt-2" : "mt-4"} inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-bold ${t.boat ? "border border-line bg-white text-ink" : "bg-primary text-white"}`}>Book this route</Link>
              </li>
            ))}
          </ul>
        )}
      </Band>

      <AppNote />
    </>
  );
}
