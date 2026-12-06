"use client";

import { api } from "@kadao/backend/api";
import { formatPeso } from "@kadao/core";
import { useQuery } from "convex/react";
import { ArrowRight, MapPin, Navigation } from "lucide-react";
import { useState } from "react";

import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";
import { manilaToday } from "@/lib/format";

const TENANT = "bolinao";
const PICKUP = "Poblacion TODA Terminal";

/**
 * Hero widget: the official TODA fare for a destination, read live from the fare table in force.
 * Booking itself happens in the Kadao app (pay the fee online, the fare in cash to the driver).
 */
export function FareCheck() {
  return (
    <PublicCatalogGate service="rides" needsPricing fallback={
      <p className="rounded-2xl border border-line bg-white/90 p-4 text-sm font-medium text-ink">
        Official fare quotes are currently unavailable.
      </p>
    }>
      <FareQuoteForm />
    </PublicCatalogGate>
  );
}

function FareQuoteForm() {
  const onDate = manilaToday();
  const catalog = useQuery(api.catalog.destinations, { tenantSlug: TENANT, onDate });
  const [slug, setSlug] = useState("");
  const selected = slug || catalog?.destinations[0]?.slug || "";
  const quote = useQuery(api.catalog.rideQuote, selected ? { tenantSlug: TENANT, onDate, destinationSlug: selected } : "skip");

  return (
    <div className="rounded-[2rem] border border-white/40 bg-white/70 p-3 shadow-2xl shadow-primary/5 backdrop-blur-md sm:p-4">
      <div className="flex flex-col gap-3 md:flex-row">
        <div className="flex-1 rounded-2xl border border-line bg-white p-4">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-faint">Pickup</p>
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <MapPin size={16} className="shrink-0 text-primary" aria-hidden /> {PICKUP}
          </p>
        </div>
        <label className="flex-1 rounded-2xl border border-line bg-white p-4 focus-within:ring-2 focus-within:ring-primary/20">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-faint">Destination</span>
          <span className="flex items-center gap-2">
            <Navigation size={16} className="shrink-0 text-accent" aria-hidden />
            <select
              value={selected}
              onChange={(e) => setSlug(e.target.value)}
              disabled={!catalog}
              className="-my-2 min-h-10 w-full bg-transparent text-sm font-medium text-ink focus:outline-none"
            >
              {catalog ? null : <option>Loading destinations…</option>}
              {catalog?.destinations.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name}
                </option>
              ))}
            </select>
          </span>
        </label>
        <a
          href="#app"
          className={cn(btn.primary, "flex min-h-14 items-center justify-center gap-2 px-6 shadow-cta transition-colors md:min-h-14")}
        >
          Book in the app <ArrowRight size={18} aria-hidden />
        </a>
      </div>
      <p className="px-2 pt-3 text-sm text-muted" aria-live="polite">
        {quote ? (
          <>
            Official TODA fare <b className="text-ink">{formatPeso(quote.fare)}</b>, cash to your driver · booking fee{" "}
            <b className="text-ink">{formatPeso(quote.bookingFee)}</b> online (GCash or Maya)
          </>
        ) : (
          "Choose a destination to see the official fare."
        )}
      </p>
    </div>
  );
}
