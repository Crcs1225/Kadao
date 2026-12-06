"use client";

import "leaflet/dist/leaflet.css";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { divIcon, layerGroup, map, marker, tileLayer, type LatLngTuple } from "leaflet";
import { useEffect, useRef, useState } from "react";

import { useCatalogTenant } from "@/features/site/public-catalog-gate";

const BOLINAO: LatLngTuple = [16.365, 119.848];

const landmarkNames: Record<string, string> = {
  terminal: "Bolinao Tricycle Station, Balgua Street",
  patar: "Patar White Sand Beach",
  falls: "Bolinao Falls 1",
  poblacion: "Bolinao Patio and Plaza",
};

export function RidePlaceMap({ pickup, dropoff, onPickup, onDropoff, disabled, itinerary, focusedStop }: {
  pickup?: string; dropoff?: string;
  onPickup?: (id: string) => void; onDropoff?: (id: string) => void;
  disabled?: boolean; itinerary?: readonly string[]; focusedStop?: string;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const tenantSlug = useCatalogTenant();
  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug });
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof map> | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const view = map(container.current, { scrollWheelZoom: false }).setView(BOLINAO, 12);
    instance.current = view;
    const configuredTiles = process.env.NEXT_PUBLIC_RIDE_MAP_TILE_URL;
    tileLayer(configuredTiles || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(view);
    return () => {
      view.remove();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    const view = instance.current;
    if (!view || !places?.length) return;
    const pins = layerGroup().addTo(view);
    const allCoordinates: LatLngTuple[] = [];
    const selectedCoordinates: LatLngTuple[] = [];

    for (const place of places) {
      const stopNumber = itinerary ? itinerary.indexOf(place.id) + 1 : 0;
      if (itinerary && !stopNumber) continue;
      if (!place.name.toLowerCase().includes(term)) continue;
      if (!place.location) continue;
      const position: LatLngTuple = [place.location.lat, place.location.lng];
      const landmark = landmarkNames[place.id];
      allCoordinates.push(position);
      const role = place.id === pickup && place.id === dropoff ? "Pickup and drop-off"
        : place.id === pickup ? "Pickup" : place.id === dropoff ? "Drop-off" : null;
      if (role || place.id === focusedStop) selectedCoordinates.push(position);
      const name = stopNumber ? `Stop ${stopNumber}: ${place.name}` : role ? `${role}: ${place.name}` : place.name;
      const label = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = landmark ? `${name} (${landmark})` : name;
      const directions = document.createElement("a");
      directions.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(position.join(","))}`;
      directions.target = "_blank";
      directions.rel = "noopener noreferrer";
      directions.textContent = "Open in Google Maps";
      directions.className = "mt-1 block";
      label.append(title, directions);
      for (const [caption, select] of [["Use as pickup", onPickup], ["Use as drop-off", onDropoff]] as const) {
        if (!select) continue;
        const action = document.createElement("button");
        action.type = "button";
        action.textContent = caption;
        action.disabled = Boolean(disabled);
        action.className = "mt-2 mr-2 min-h-9 rounded-lg border border-line px-2 font-semibold text-ink";
        action.addEventListener("click", () => { view.closePopup(); select(place.id); });
        label.append(action);
      }
      const pin = marker(position, {
        alt: name,
        title: name,
        icon: divIcon({
          className: `rounded-full border-[3px] border-white shadow-md ${role || stopNumber ? "bg-primary" : "bg-slate-600"}`,
          html: stopNumber ? `<span class="block text-center text-xs font-bold leading-[22px] text-white">${stopNumber}</span>` : false,
          iconSize: stopNumber ? [28, 28] : role ? [20, 20] : [14, 14],
        }),
        zIndexOffset: role ? 1000 : 0,
      }).bindPopup(label).addTo(pins);
      if (place.id === focusedStop) pin.openPopup();
    }

    if (allCoordinates.length) view.fitBounds(selectedCoordinates.length ? selectedCoordinates : allCoordinates, {
      padding: [28, 28], maxZoom: selectedCoordinates.length === 1 ? 14 : 15,
    });
    return () => { pins.remove(); };
  }, [places, pickup, dropoff, onPickup, onDropoff, disabled, term, itinerary, focusedStop]);

  const hasPin = (id: string) => places?.some((place) => place.id === id && place.location);
  const missingPin = places && [pickup, dropoff].some((id) => id && !hasPin(id));
  const hasMatches = places?.some((place) => place.name.toLowerCase().includes(term) && place.location);

  return (
    <>
      {!itinerary && <label className="grid max-w-md gap-1 text-sm font-bold text-ink">
        Search map places
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search for a market, landmark, or resort"
          className="min-h-11 rounded-2xl border border-line bg-white px-4 font-normal" />
      </label>}
      {!itinerary && places && !hasMatches && <p role="status" className="text-sm text-muted">No mapped places match your search.</p>}
      <div ref={container} role="region" aria-label={itinerary ? "Map of tour stops" : "Map of Bolinao ride places"}
        className={`isolate w-full overflow-hidden rounded-2xl border border-line bg-primary-soft ${itinerary ? "h-72 sm:h-96" : "aspect-square"}`} />
      {itinerary && places && itinerary.some((id) => !hasPin(id)) && <p className="text-sm text-muted">Some itinerary stops do not have map pins.</p>}
      {missingPin && <p className="text-sm text-muted">Some selected places have no map pin yet. You can still choose them in the trip form.</p>}
    </>
  );
}
