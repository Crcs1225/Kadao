"use client";

import Link from "next/link";
import { api } from "@kadao/backend/api";
import { formatPeso } from "@kadao/core";
import { useQuery } from "convex/react";
import { ArrowRight, MapPin, Navigation } from "lucide-react";
import { useState } from "react";

import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";
import { TENANT } from "@/lib/tenant";



/**
 * Hero widget: the price of a private one-way tricycle from the terminal, at Kadao's set rate
 * (private charters, 2026-12-07). Booking happens in the dashboard: the full price is paid online.
 */
export function FareCheck() {
  return (
    <PublicCatalogGate service="rides" needsSettings fallback={
      <Link href="/dashboard/book" className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-primary px-6 text-sm font-bold text-white">
        <Navigation size={16} aria-hidden /> Book a private ride
      </Link>
    }>
      <FareQuoteForm />
    </PublicCatalogGate>
  );
}

function FareQuoteForm() {
  const list = useQuery(api.rideRates.priceList, { tenantSlug: TENANT });
  const [id, setId] = useState("");
  const places = list?.prices.filter((p) => p.kind === "landmark") ?? [];
  const selected = places.find((p) => p.id === id) ?? places[0];

  return (
    <div className="rounded-[2rem] border border-white/40 bg-white/70 p-3 shadow-2xl shadow-primary/5 backdrop-blur-md sm:p-4">
      <div className="flex flex-col gap-3 md:flex-row">
        <div className="flex-1 rounded-2xl border border-line bg-white p-4">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-faint">Pickup</p>
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <MapPin size={16} className="shrink-0 text-primary" aria-hidden /> {list?.from ?? "Town center"}
          </p>
        </div>
        <label className="flex-1 rounded-2xl border border-line bg-white p-4 focus-within:ring-2 focus-within:ring-primary/20">
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-faint">Destination</span>
          <span className="flex items-center gap-2">
            <Navigation size={16} className="shrink-0 text-accent" aria-hidden />
            <Select value={selected?.id ?? ""} onValueChange={setId} disabled={!list}>
              <SelectTrigger aria-label="Destination" className="-my-2 min-h-10 border-0 bg-transparent px-0 font-medium shadow-none focus-visible:ring-0 md:min-h-10">
                <SelectValue placeholder="Loading destinations…" />
              </SelectTrigger>
              <SelectContent>
                {places.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </span>
        </label>
        <a
          href="/dashboard/book"
          className={cn(btn.primary, "flex min-h-14 items-center justify-center gap-2 px-6 shadow-cta transition-colors md:min-h-14")}
        >
          Book a ride <ArrowRight size={18} aria-hidden />
        </a>
      </div>
      <p className="px-2 pt-3 text-sm text-muted" aria-live="polite">
        {selected ? (
          <>
            Private tricycle, one-way: <b className="text-ink">{formatPeso(selected.fare)}</b> + Kadao booking fee, paid online. No other passengers.
          </>
        ) : (
          "Choose a destination to see the price."
        )}
      </p>
    </div>
  );
}
