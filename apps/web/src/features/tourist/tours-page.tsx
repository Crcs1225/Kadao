"use client";

import { api } from "@kadao/backend/api";
import { TRIP_LABEL } from "@kadao/core";
import { useQuery } from "convex/react";
import { Map, MapPin, Timer } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { pesoExact } from "@/lib/format";
import { HeartButton } from "@/features/favorites/heart-button";

import { TourItinerary } from "./tour-itinerary";
import { ToursTabs } from "./tours-tabs";
import { button, card, PageTitle } from "./tourist-ui";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/loading";

/**
 * Suggested routes (decided 2026-12-11): Kadao's old tour packages, now booked as a half-day or whole-day private
 * ride. The ride's price is the day ride's; the driver gets the route's stops.
 */
export function ToursPage() {
  const tenantSlug = useCatalogTenant();
  const preselected = useSearchParams().get("tour");
  const [routeId, setRouteId] = useState<string | null>(preselected);
  const routes = useQuery(api.catalog.tours, { tenantSlug });
  const selected = routes?.find((r) => r._id === routeId) ?? null;

  return (
    <div className="min-w-0">
      <PageTitle title="Tours">Book a tricycle by the half or whole day on one of Kadao&apos;s suggested routes, or an LGU-certified local guide.</PageTitle>
      <ToursTabs />
      <section aria-labelledby="suggested-routes" className="min-w-0 space-y-4">
        <h2 id="suggested-routes" className="flex items-center gap-2 text-xl font-extrabold"><Map size={20} className="text-primary" aria-hidden /> Suggested routes</h2>
        <p className="text-sm text-muted">Pick a route, then book it as a day ride: the price is the half-day or whole-day ride&apos;s, paid online, and your driver follows the stops.</p>
        {routes === undefined ? <Loading label="Loading routes…" /> : routes.length === 0 ? <p className={card}>No suggested routes right now. You can still <Link className="font-semibold underline" href="/dashboard/book?trip=half_day">book a half-day ride</Link>.</p> : (
          <div className="grid gap-4 lg:grid-cols-2">
            {routes.map((r) => (
              <article key={r._id} className={`${card} relative min-w-0 ${selected?._id === r._id ? "ring-2 ring-primary" : ""}`}>
                <HeartButton kind="tour" targetId={r._id} name={r.name} className="absolute top-3 right-3 z-10" />
                <span className="flex flex-wrap items-center gap-2 pr-10">
                  {r.tag ? <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{r.tag}</span> : null}
                  <span className="flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-bold text-muted"><Timer size={12} aria-hidden /> About {r.durationHours} hours</span>
                  <span className="flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-bold text-muted"><MapPin size={12} aria-hidden /> {r.stops.length} {r.stops.length === 1 ? "stop" : "stops"}</span>
                </span>
                <h3 className="mt-3 text-xl font-bold text-ink">{r.name}</h3>
                <p className="mt-1 text-sm text-muted">{r.stopNames.join(" → ")}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.boat ? <Link href={`/dashboard/book?vehicle=boat&trip=${r.trip}&route=${r._id}`} className={button.primary}>Book by boat · {pesoExact(r.boat.fare)}</Link> : null}
                  <Link href={`/dashboard/book?trip=${r.trip}&route=${r._id}`} className={r.boat ? button.outline : button.primary}>Book a {TRIP_LABEL[r.trip].toLowerCase()} ride</Link>
                  <Button type="button" variant="outline" size="lg" aria-pressed={selected?._id === r._id} onClick={() => setRouteId(selected?._id === r._id ? null : r._id)}>
                    {selected?._id === r._id ? "Hide the stops" : "See the stops"}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
        {selected && <TourItinerary key={selected._id} stops={selected.stops} names={selected.stopNames} />}
      </section>
    </div>
  );
}
