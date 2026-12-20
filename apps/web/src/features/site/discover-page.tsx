"use client";

import { api } from "@kadao/backend/api";
import { formatPeso, TRIP_LABEL } from "@kadao/core";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowRight, Clock, Droplets, Landmark, Mountain, Route, Ship, Store, Ticket, Timer, Waves, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { btn } from "@/components/ui/button-styles";
import { Loading } from "@/components/ui/loading";
import { cn } from "@/lib/cn";
import { manilaToday } from "@/lib/format";

import { SPOT_PHOTO_CREDITS } from "./photo-credits";
import { RecommendedByKadao } from "./recommended";
import { AppNote, PageHero, TENANT } from "./site-parts";
const CATEGORY: Record<string, { icon: LucideIcon; label: string; plural: string; tint: string }> = {
  beach: { icon: Waves, label: "Beach", plural: "Beaches", tint: "from-primary to-accent" },
  falls: { icon: Droplets, label: "Falls", plural: "Falls", tint: "from-primary to-accent" },
  landmark: { icon: Landmark, label: "Landmark", plural: "Landmarks", tint: "from-accent to-pink" },
  cave: { icon: Mountain, label: "Cave", plural: "Caves", tint: "from-accent to-primary" },
  town: { icon: Store, label: "Town", plural: "Town", tint: "from-pink to-accent" },
};

type Spot = FunctionReturnType<typeof api.catalog.spots>[number];

/** Public Discover page: spots with the price of a private ride to each, and the suggested day-ride routes. */
export function DiscoverPage() {
  const onDate = manilaToday();
  const spots = useQuery(api.catalog.spots, { tenantSlug: TENANT });
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug: TENANT });
  const ridesOpen = launch?.services?.rides !== false;
  const prices = useQuery(api.rideRates.priceList, ridesOpen ? { tenantSlug: TENANT } : "skip");
  const tours = useQuery(api.catalog.tours, launch && ridesOpen ? { tenantSlug: TENANT, onDate } : "skip");
  const fareOf = new Map(prices?.prices.map((p) => [p.id, p.fare]));
  const [category, setCategory] = useState<string>("all");

  const categories = spots ? [...new Set(spots.map((s) => s.category))].filter((c) => CATEGORY[c]) : [];
  const shown = spots?.filter((s) => category === "all" || s.category === category);

  return (
    <>
      <PageHero eyebrow="Discover Bolinao" title="Beaches, falls and caves," accent="one ride away.">
        Find places to visit around Bolinao and see the price of a private ride from {prices?.from ?? "the town center"} before you book.
      </PageHero>

      <section id="places" className="scroll-mt-20 px-4 pb-16 sm:px-6 sm:pb-20" aria-labelledby="places-heading">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 id="places-heading" className="text-3xl font-extrabold tracking-tight sm:text-4xl">Places to go</h2>
              <p className="mt-3 text-muted">Ride prices are for a private one-way tricycle at Kadao&apos;s set rate. Two-way, half-day and whole-day rides are on the booking page.</p>
            </div>
            {categories.length > 1 ? (
              <div role="group" aria-label="Filter places" className="flex flex-wrap gap-2">
                {["all", ...categories].map((c) => {
                  const meta = CATEGORY[c];
                  const count = c === "all" ? spots!.length : spots!.filter((s) => s.category === c).length;
                  const active = category === c;
                  return (
                    <button key={c} type="button" aria-pressed={active} onClick={() => setCategory(c)}
                      className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-input border px-4 text-sm font-semibold transition-colors",
                        active ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-accent hover:bg-cream")}>
                      {meta ? <meta.icon size={15} aria-hidden /> : null}
                      {meta ? meta.plural : "All"}
                      <span className={cn("text-xs", active ? "text-white/80" : "text-faint")}>{count}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {shown === undefined ? (
            <Loading label="Loading places…" />
          ) : shown.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-section border border-line bg-white p-6">
              <p className="font-semibold text-ink">Going somewhere in Bolinao? Pick any place on the booking page.</p>
              <Link href="/dashboard/book" className={cn(btn.primary, "px-5 md:min-h-11")}>Book a ride <ArrowRight size={16} aria-hidden /></Link>
            </div>
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((s) => <SpotCard key={s.slug} spot={s} fare={fareOf.get(s.slug)} canBook={ridesOpen} />)}
            </ul>
          )}
        </div>
      </section>

      <section id="tours" className="scroll-mt-20 bg-cream px-4 py-16 sm:px-6 sm:py-20" aria-labelledby="tours-heading">
        <div className="mx-auto max-w-7xl">
          <div className="mb-10 max-w-2xl">
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-pink px-3 py-1 text-xs font-bold uppercase tracking-wider text-on-pink"><Route size={14} aria-hidden /> Day rides</p>
            <h2 id="tours-heading" className="text-3xl font-extrabold tracking-tight sm:text-4xl">Suggested routes</h2>
            <p className="mt-3 text-muted">Book a tricycle by the half or whole day and your driver takes you around these stops, at Kadao&apos;s set price, paid online.</p>
          </div>
          {!ridesOpen ? (
            <p className="text-sm text-muted">Day rides are coming soon.</p>
          ) : tours === undefined ? (
            <Loading label="Loading routes…" />
          ) : tours.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-section border border-line bg-white p-6">
              <p className="font-semibold text-ink">Make your own route: pick your stops for a half or whole day ride.</p>
              <Link href="/dashboard/book?trip=whole_day" className={cn(btn.primary, "px-5 md:min-h-11")}>Choose my stops <ArrowRight size={16} aria-hidden /></Link>
            </div>
          ) : (
            <ul className="grid gap-6 lg:grid-cols-3">
              {tours.map((t) => {
                const price = prices ? (t.trip === "half_day" ? prices.halfDay : prices.wholeDay) : null;
                return (
                  <li key={t._id} className="flex flex-col rounded-section border border-line bg-white p-6 shadow-soft sm:p-7">
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                      {t.tag ? <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{t.tag}</span> : null}
                      <span className="flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-bold text-muted">
                        <Timer size={12} aria-hidden /> {t.durationHours} hours
                      </span>
                    </div>
                    <h3 className="text-xl font-bold text-ink">{t.name}</h3>
                    <ol className="relative mt-5 flex-1 space-y-3 text-sm font-medium text-ink/80">
                      <span aria-hidden className="absolute bottom-3 left-3 top-3 border-l-2 border-dashed border-accent" />
                      {t.stopNames.map((stop, i) => (
                        <li key={stop} className="relative flex items-center gap-3">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white ring-4 ring-white">{i + 1}</span>
                          {stop}
                        </li>
                      ))}
                    </ol>
                    <div className="mt-6 flex items-end justify-between gap-3 rounded-card bg-[linear-gradient(160deg,#EAF2FF_0%,#FFF4F4_70%)] p-4">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-primary">{TRIP_LABEL[t.trip]}</p>
                        {price !== null && prices ? <p className="mt-1 text-2xl font-extrabold text-ink">{formatPeso(price)}</p> : <p className="mt-1 text-sm font-semibold text-ink">Set price, paid online</p>}
                        {price !== null && prices ? <p className="text-xs text-muted">by {prices.vehicle}, paid online</p> : null}
                      </div>
                      <Ticket size={22} className="text-accent" aria-hidden />
                    </div>
                    <Link href={`/dashboard/book?trip=${t.trip}&route=${t._id}`} className={cn(btn.primary, "mt-4 px-5 md:min-h-11")}>
                      Book this route <ArrowRight size={16} aria-hidden />
                    </Link>
                    {t.boat ? (
                      <Link href={`/dashboard/book?vehicle=boat&trip=${t.trip}&route=${t._id}`} className={cn(btn.outline, "mt-2 px-5 md:min-h-11")}>
                        <Ship size={16} aria-hidden /> Or by boat: {formatPeso(t.boat.fare)}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <RecommendedByKadao />

      <AppNote />
    </>
  );
}

function SpotCard({ spot: s, fare, canBook }: { spot: Spot; fare: number | undefined; canBook: boolean }) {
  const c = CATEGORY[s.category] ?? CATEGORY.town!;
  const photo = Object.hasOwn(SPOT_PHOTO_CREDITS, s.slug) ? `/tour-stops/${s.slug}.webp` : null;
  return (
    <li className="group flex flex-col overflow-hidden rounded-section border border-line bg-white shadow-soft transition-shadow hover:shadow-[0_24px_60px_-30px_rgb(58_134_255/0.45)]">
      <div className={cn("relative isolate flex h-48 items-start justify-between p-4", photo ? "" : `bg-gradient-to-br ${c.tint}`)}>
        {photo ? (
          <>
            <Image src={photo} alt={s.name} fill sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw" className="-z-20 object-cover transition-transform duration-500 group-hover:scale-105" />
            <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(17_24_39/0.25)_0%,transparent_40%,rgb(17_24_39/0.45)_100%)]" />
          </>
        ) : (
          <c.icon aria-hidden size={96} strokeWidth={1.25} className="absolute bottom-3 right-4 -z-10 text-white/60" />
        )}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-ink"><c.icon size={13} aria-hidden /> {c.label}</span>
        {fare !== undefined ? (
          <span className="absolute bottom-4 left-4 rounded-2xl bg-white px-3 py-1.5 text-sm font-extrabold text-ink shadow-sm">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-widest text-primary">Ride</span>{formatPeso(fare)}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-xl font-bold text-ink">{s.name}</h3>
        <p className="mt-1 font-medium text-primary">{s.tagline}</p>
        <p className="mt-3 flex-1 text-sm text-muted">{s.description}</p>
        <ul className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-ink/80">
          {/* entryFee is stored in whole pesos */}
          <li className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1.5"><Ticket size={13} aria-hidden /> {s.entryFee === null ? "No entrance fee listed" : `Entrance ${formatPeso(s.entryFee * 100)}`}</li>
          {s.openHours ? <li className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1.5"><Clock size={13} aria-hidden /> {s.openHours}</li> : null}
        </ul>
        {canBook ? (
          <div className="mt-5 grid gap-2">
            <Link href={`/dashboard/book?to=${encodeURIComponent(s.slug)}`} className={cn(btn.primary, "px-5 md:min-h-11")}>
              Book a ride here <ArrowRight size={16} aria-hidden />
            </Link>
            {s.boat ? (
              <Link href={`/dashboard/book?vehicle=boat&to=${encodeURIComponent(s.slug)}`} className={cn(btn.outline, "px-5 md:min-h-11")}>
                <Ship size={16} aria-hidden /> Boat from {s.boat.landing}: {formatPeso(s.boat.fare)}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
