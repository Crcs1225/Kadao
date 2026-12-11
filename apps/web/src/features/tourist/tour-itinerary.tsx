"use client";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { MapPin } from "lucide-react";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";

import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { pesoExact } from "@/lib/format";

import { TourStopPhotos } from "./tour-stop-photos";
import { card } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";

const ItineraryMap = dynamic(() => import("./ride-place-map").then((module) => module.RidePlaceMap), {
  ssr: false,
  loading: () => <Loading label="Loading itinerary map…" />,
});

export function TourItinerary({ stops, names }: { stops: string[]; names: string[] }) {
  const tenantSlug = useCatalogTenant();
  const spots = useQuery(api.catalog.spots, { tenantSlug });
  const [showMap, setShowMap] = useState(false);
  const [focusedStop, setFocusedStop] = useState<string>();
  const mapPanel = useRef<HTMLDivElement>(null);
  const spotBySlug = new Map(spots?.map((spot) => [spot.slug, spot]));

  function locate(slug: string) {
    setFocusedStop(slug);
    setShowMap(true);
    window.requestAnimationFrame(() => mapPanel.current?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <section className={`${card} space-y-4`} aria-labelledby="tour-itinerary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tour-itinerary" className="text-xl font-extrabold">Itinerary</h2>
        <Button type="button" variant="outline" size="lg" aria-expanded={showMap} aria-controls="tour-stop-map"
          onClick={() => { setFocusedStop(undefined); setShowMap((visible) => !visible); }}>
          <MapPin size={16} aria-hidden /> {showMap ? "Hide map" : "View stop map"}
        </Button>
      </div>
      <ol className="divide-y divide-line">
        {stops.map((slug, index) => {
          const spot = spotBySlug.get(slug);
          return (
            <li key={`${slug}-${index}`} className="flex items-center gap-3 py-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary" aria-hidden>{index + 1}</span>
              <div className="min-w-0">
                {spot ? (
                  <button type="button" className="min-h-10 text-left font-bold text-ink hover:underline"
                    onClick={() => locate(slug)}>{names[index] ?? spot.name}</button>
                ) : <p className="font-bold text-ink">{names[index] ?? slug}</p>}
                {spot?.entryFee != null && <p className="text-xs text-muted">Listed entrance fee {pesoExact(spot.entryFee)}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <TourStopPhotos stops={stops} names={names} onLocate={locate} />
      <div ref={mapPanel} id="tour-stop-map" hidden={!showMap}>
        {showMap && <ItineraryMap itinerary={stops} focusedStop={focusedStop} />}
      </div>
    </section>
  );
}
