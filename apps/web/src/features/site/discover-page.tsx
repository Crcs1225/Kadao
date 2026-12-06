"use client";

import { api } from "@kadao/backend/api";
import { formatPeso } from "@kadao/core";
import { useQuery } from "convex/react";
import { Clock, Droplets, Landmark, Mountain, Store, Ticket, Timer, Waves, type LucideIcon } from "lucide-react";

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

/** Public Discover page: spots with the official TODA fare to each, and the tour packages. */
export function DiscoverPage() {
  const onDate = manilaToday();
  const spots = useQuery(api.catalog.spots, { tenantSlug: TENANT });
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug: TENANT });
  const fares = useQuery(api.catalog.destinations, launch?.faresReady && launch.services?.rides !== false ? { tenantSlug: TENANT, onDate } : "skip");
  const tours = useQuery(api.catalog.tours, launch?.settingsReady && launch.services?.tours !== false ? { tenantSlug: TENANT, onDate } : "skip");
  const fareOf = new Map(fares?.destinations.map((d) => [d.slug, d.fare]));

  return (
    <>
      <PageHero eyebrow="Discover Bolinao" title="Beaches, falls and caves," accent="one ride away.">
        Find places to visit around Bolinao and check the official TODA fare from the Poblacion terminal when available.
      </PageHero>

      <Band title="Places to go" intro={launch?.faresReady ? "Fares come from the LGU-approved fare table in force today." : "Official fares will appear here after approval."}>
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
                        <dt className="text-[10px] font-bold uppercase tracking-widest text-muted">TODA fare</dt>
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
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Band>

      <Band id="tours" tint="bg-transparent" title="Tour packages" intro="A TODA driver takes you around the stops in one trip. The package price is cash to the driver; the tour service fee is paid online.">
        {launch?.services?.tours === false ? (
          <p className="text-sm text-muted">Tours are coming soon.</p>
        ) : launch?.settingsReady === false ? (
          <p className="text-sm text-muted">Tour prices and booking details are being prepared.</p>
        ) : tours === undefined ? (
          <Loading label="Loading tours…" />
        ) : tours.length === 0 ? (
          <p className="text-sm text-muted">No tour packages are listed yet.</p>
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
                <div className="mt-6 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-2xl bg-white p-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Package · cash</p>
                    <p className="mt-1 text-lg font-extrabold text-primary">{formatPeso(t.price)}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Service fee · online</p>
                    <p className="mt-1 text-lg font-extrabold text-ink">{formatPeso(t.serviceFee)}</p>
                  </div>
                </div>
                <p className="mt-4 flex items-start gap-2 text-xs text-muted">
                  <Ticket size={14} className="mt-0.5 shrink-0" aria-hidden />
                  Tours end by {t.cutoffTime}. Extra time is {formatPeso(t.overtimePerHour)} per started hour, only if you confirm it in the app.
                </p>
              </li>
            ))}
          </ul>
        )}
      </Band>

      <AppNote />
    </>
  );
}
