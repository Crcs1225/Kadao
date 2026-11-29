"use client";

import "leaflet/dist/leaflet.css";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { divIcon, layerGroup, map, marker, tileLayer, type LatLngTuple } from "leaflet";
import { useEffect, useRef, useState } from "react";

import { TENANT } from "@/features/site/site-parts";

const BOLINAO: LatLngTuple = [16.365, 119.848];

// Public map points for the existing Bolinao ride catalog. Broad areas use a named landmark.
const ridePins: Record<string, { position: LatLngTuple; landmark?: string }> = {
  // https://www.openstreetmap.org/node/3268411662
  terminal: { position: [16.38886, 119.89287], landmark: "Bolinao Tricycle Station, Balgua Street" },
  // https://www.lakadpilipinas.com/2017/03/bolinao-travel-blog-guide-itinerary-budget.html
  patar: { position: [16.301255, 119.780459], landmark: "Patar White Sand Beach" },
  lighthouse: { position: [16.307248, 119.785545] },
  falls: { position: [16.305901, 119.860137], landmark: "Bolinao Falls 1" },
  "enchanted-cave": { position: [16.343439, 119.803611] },
  "st-james": { position: [16.388625, 119.893579] },
  // https://www.openstreetmap.org/way/169408293
  poblacion: { position: [16.38857, 119.89327], landmark: "Bolinao Patio and Plaza" },
};

export function RidePlaceMap({ pickup, dropoff, onPickup, onDropoff, disabled }: {
  pickup?: string; dropoff?: string;
  onPickup: (id: string) => void; onDropoff: (id: string) => void;
  disabled: boolean;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug: TENANT });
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
      if (!place.name.toLowerCase().includes(term)) continue;
      const pin = place.location ? { position: [place.location.lat, place.location.lng] as LatLngTuple } : ridePins[place.id];
      if (!pin) continue;
      const { position, landmark } = pin;
      allCoordinates.push(position);
      const role = place.id === pickup && place.id === dropoff ? "Pickup and drop-off"
        : place.id === pickup ? "Pickup" : place.id === dropoff ? "Drop-off" : null;
      if (role) selectedCoordinates.push(position);
      const name = role ? `${role}: ${place.name}` : place.name;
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
        const action = document.createElement("button");
        action.type = "button";
        action.textContent = caption;
        action.disabled = disabled;
        action.className = "mt-2 mr-2 min-h-9 rounded-lg border border-line px-2 font-semibold text-ink";
        action.addEventListener("click", () => { view.closePopup(); select(place.id); });
        label.append(action);
      }
      marker(position, {
        alt: name,
        title: name,
        icon: divIcon({
          className: `rounded-full border-[3px] border-white shadow-md ${role ? "bg-primary" : "bg-slate-600"}`,
          iconSize: role ? [20, 20] : [14, 14],
        }),
        zIndexOffset: role ? 1000 : 0,
      }).bindPopup(label).addTo(pins);
    }

    if (allCoordinates.length) view.fitBounds(selectedCoordinates.length ? selectedCoordinates : allCoordinates, {
      padding: [28, 28], maxZoom: selectedCoordinates.length === 1 ? 14 : 15,
    });
    return () => { pins.remove(); };
  }, [places, pickup, dropoff, onPickup, onDropoff, disabled, term]);

  const hasPin = (id: string) => places?.some((place) => place.id === id && (place.location || Object.hasOwn(ridePins, id)));
  const missingPin = places && [pickup, dropoff].some((id) => id && !hasPin(id));
  const hasMatches = places?.some((place) => place.name.toLowerCase().includes(term) && (place.location || Object.hasOwn(ridePins, place.id)));

  return (
    <>
      <label className="grid max-w-md gap-1 text-sm font-bold text-ink">
        Search map places
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search for a market, landmark, or resort"
          className="min-h-11 rounded-2xl border border-line bg-white px-4 font-normal" />
      </label>
      {places && !hasMatches && <p role="status" className="text-sm text-muted">No mapped places match your search.</p>}
      <div ref={container} role="region" aria-label="Map of Bolinao ride places"
        className="isolate h-64 w-full overflow-hidden rounded-2xl border border-line bg-primary-soft sm:h-80" />
      {missingPin && <p className="text-sm text-muted">Some selected places have no map pin yet. You can still choose them in the trip form.</p>}
    </>
  );
}
