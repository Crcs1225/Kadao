"use client";

import { api } from "@kadao/backend/api";
import { formatPeso } from "@kadao/core";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowRight, BadgeCheck, MapPin, Navigation, Users } from "lucide-react";
import { useState } from "react";

import { CatalogErrorBoundary } from "@/features/site/public-catalog-gate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";
import { TENANT } from "@/lib/tenant";

/**
 * Landing widget: the price of a private one-way tricycle from the terminal, at Kadao's set rate
 * (private charters, 2026-12-07). Booking happens in the dashboard: the full price is paid online.
 * The card always shows: before ride prices are set up (or if they fail to load) it keeps its look and
 * offers the booking page instead of a price.
 */
export function FareCheck() {
  return (
    <CatalogErrorBoundary fallback={<FareCard list={null} />}>
      <FareQuoteForm />
    </CatalogErrorBoundary>
  );
}

/** How many destinations get a one-tap chip; the rest are in the list. */
const QUICK_PICKS = 5;

function FareQuoteForm() {
  return <FareCard list={useQuery(api.rideRates.priceList, { tenantSlug: TENANT })} />;
}

/** `undefined` while loading, `null` when there are no ride prices to show. */
function FareCard({ list }: { list: FunctionReturnType<typeof api.rideRates.priceList> | undefined }) {
  const [id, setId] = useState("");
  const places = list?.prices.filter((p) => p.kind === "landmark") ?? [];
  const selected = places.find((p) => p.id === id) ?? places[0];
  /** No price to show: rides have no prices yet, or no destination has one. */
  const noPrices = list === null || (list !== undefined && places.length === 0);
  const bookHref = selected ? `/dashboard/book?to=${encodeURIComponent(selected.id)}` : "/dashboard/book";

  return (
    <div className="grid gap-3 rounded-section border border-line bg-white p-3 shadow-[0_24px_60px_-30px_rgb(58_134_255/0.35)] sm:p-4 md:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="p-2 sm:p-3">
        {/* The route: where the ride starts, and where it goes. */}
        <ol className="relative grid gap-4">
          <span aria-hidden className="absolute bottom-7 left-[1.15rem] top-7 border-l-2 border-dashed border-accent" />
          <li className="relative flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"><MapPin size={18} aria-hidden /></span>
            <span>
              <span className="block text-[11px] font-bold uppercase tracking-widest text-faint">From</span>
              <span className="text-sm font-semibold text-ink sm:text-base">{list?.from ?? "Bolinao town center"}</span>
            </span>
          </li>
          <li className="relative flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-pink text-on-pink"><Navigation size={18} aria-hidden /></span>
            <label className="min-w-0 flex-1">
              <span className="block text-[11px] font-bold uppercase tracking-widest text-faint">To</span>
              {noPrices ? (
                <a href="/dashboard/book" className="mt-0.5 flex min-h-11 items-center rounded-input border border-line bg-cream/60 px-3 text-sm font-semibold text-ink hover:border-accent">
                  Choose any place in Bolinao
                </a>
              ) : <Select value={selected?.id ?? ""} onValueChange={setId} disabled={!list}>
                <SelectTrigger aria-label="Destination" className="-ml-px mt-0.5 min-h-11 w-full rounded-input border-line bg-cream/60 font-semibold md:min-h-11">
                  <SelectValue placeholder="Loading destinations…" />
                </SelectTrigger>
                <SelectContent>
                  {places.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>}
            </label>
          </li>
        </ol>
        {!noPrices && <div className="mt-5">
          <p className="mb-2 text-xs font-bold text-muted">Popular stops</p>
          <ul className="flex flex-wrap gap-2">
            {list === undefined
              ? Array.from({ length: QUICK_PICKS }, (_, i) => <li key={i} className="h-9 w-28 animate-pulse rounded-full bg-line" />)
              : places.slice(0, QUICK_PICKS).map((d) => {
                const active = d.id === selected?.id;
                return (
                  <li key={d.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setId(d.id)}
                      className={cn(
                        "min-h-9 rounded-input border px-3.5 text-sm font-semibold transition-colors",
                        active ? "border-primary bg-primary text-white" : "border-line bg-white text-ink hover:border-accent hover:bg-cream",
                      )}
                    >
                      {d.name}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>}
      </div>

      <div className="flex flex-col justify-between gap-5 rounded-card bg-[linear-gradient(160deg,#EAF2FF_0%,#FFF4F4_60%,#FFD6E0_100%)] p-5" aria-live="polite">
        {selected ? (
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Private tricycle · one-way</p>
            <p className="mt-2 text-5xl font-extrabold tracking-tight text-ink">{formatPeso(selected.fare)}</p>
            <p className="mt-1 text-sm text-muted">{list?.bookingFee ? `+ ${formatPeso(list.bookingFee)} Kadao booking fee, paid online` : "Paid online before the ride"}</p>
            <ul className="mt-4 grid gap-1.5 text-sm font-medium text-ink/80">
              <li className="flex items-center gap-2"><Users size={16} className="text-primary" aria-hidden /> Just you, no other passengers</li>
              <li className="flex items-center gap-2"><BadgeCheck size={16} className="text-primary" aria-hidden /> Set price, no haggling</li>
            </ul>
          </div>
        ) : list === undefined ? (
          <p className="text-sm text-muted">Loading prices…</p>
        ) : (
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Private tricycle</p>
            <p className="mt-2 text-2xl font-extrabold tracking-tight text-ink">One-way, two-way or by the day</p>
            <p className="mt-1 text-sm text-muted">Pick your stops and see Kadao&apos;s set price before you pay online.</p>
            <ul className="mt-4 grid gap-1.5 text-sm font-medium text-ink/80">
              <li className="flex items-center gap-2"><Users size={16} className="text-primary" aria-hidden /> Just you, no other passengers</li>
              <li className="flex items-center gap-2"><BadgeCheck size={16} className="text-primary" aria-hidden /> Set price, no haggling</li>
            </ul>
          </div>
        )}
        <a href={bookHref} className={cn(btn.primary, "min-h-12 px-6 shadow-cta md:min-h-12")}>
          {selected ? "Book this ride" : "Book a ride"} <ArrowRight size={18} aria-hidden />
        </a>
      </div>
    </div>
  );
}
