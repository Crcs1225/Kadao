"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { LngLatBounds, Marker, Popup, type Map as LibreMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { createBaseMap } from "@/features/maps/base-map";
import { useCatalogTenant } from "@/features/site/public-catalog-gate";
import { Input } from "@/components/ui/input";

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
  const instance = useRef<LibreMap | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    let view: LibreMap;
    try {
      view = createBaseMap(container.current, { scrollZoom: false });
    } catch {
      // Places can still be chosen in the form.
      const id = window.setTimeout(() => setUnavailable(true), 0);
      return () => window.clearTimeout(id);
    }
    instance.current = view;
    return () => {
      view.remove();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    const view = instance.current;
    if (!view || !places?.length) return;
    const pins: Marker[] = [];
    const all = new LngLatBounds();
    const selected = new LngLatBounds();
    let selectedCount = 0;

    for (const place of places) {
      const stopNumber = itinerary ? itinerary.indexOf(place.id) + 1 : 0;
      if (itinerary && !stopNumber) continue;
      if (!place.name.toLowerCase().includes(term)) continue;
      if (!place.location) continue;
      const position: [number, number] = [place.location.lng, place.location.lat];
      const landmark = landmarkNames[place.id];
      all.extend(position);
      const role = place.id === pickup && place.id === dropoff ? "Pickup and drop-off"
        : place.id === pickup ? "Pickup" : place.id === dropoff ? "Drop-off" : null;
      if (role || place.id === focusedStop) {
        selected.extend(position);
        selectedCount++;
      }
      const name = stopNumber ? `Stop ${stopNumber}: ${place.name}` : role ? `${role}: ${place.name}` : place.name;
      const label = document.createElement("div");
      const popup = new Popup({ offset: 16, maxWidth: "260px", className: "z-10" }).setDOMContent(label);
      label.className = "pr-3 font-sans";
      const title = document.createElement("strong");
      title.textContent = landmark ? `${name} (${landmark})` : name;
      const directions = document.createElement("a");
      directions.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.location.lat},${place.location.lng}`)}`;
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
        action.addEventListener("click", () => { popup.remove(); select(place.id); });
        label.append(action);
      }
      // Not a <button>: the map opens the popup on a tap, and a button would also click on Enter.
      const dot = document.createElement("div");
      dot.setAttribute("role", "button");
      dot.title = name;
      dot.setAttribute("aria-label", name);
      dot.className = `flex cursor-pointer items-center justify-center rounded-full border-[3px] border-white text-xs font-bold text-white shadow-md ${role || stopNumber ? "z-10 bg-primary" : "bg-slate-600"} ${stopNumber ? "size-7" : role ? "size-5" : "size-4"}`;
      if (stopNumber) dot.textContent = String(stopNumber);
      const pin = new Marker({ element: dot }).setLngLat(position).setPopup(popup).addTo(view);
      dot.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        pin.togglePopup();
      });
      pins.push(pin);
      if (place.id === focusedStop) pin.togglePopup();
    }

    if (!all.isEmpty()) view.fitBounds(selectedCount ? selected : all, { padding: 40, maxZoom: selectedCount === 1 ? 14 : 15, duration: 0 });
    return () => { for (const pin of pins) { pin.getPopup()?.remove(); pin.remove(); } };
  }, [places, pickup, dropoff, onPickup, onDropoff, disabled, term, itinerary, focusedStop]);

  const hasPin = (id: string) => places?.some((place) => place.id === id && place.location);
  const missingPin = places && [pickup, dropoff].some((id) => id && !hasPin(id));
  const hasMatches = places?.some((place) => place.name.toLowerCase().includes(term) && place.location);

  return (
    <>
      {!itinerary && <label className="grid max-w-md gap-1 text-sm font-bold text-ink">
        Search map places
        <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search for a market, landmark, or resort"
          className="min-h-11 rounded-2xl border border-line bg-white px-4 font-normal" />
      </label>}
      {!itinerary && places && !hasMatches && <p role="status" className="text-sm text-muted">No mapped places match your search.</p>}
      {unavailable ? <p role="status" className="text-sm text-muted">The map needs WebGL. You can still choose places in the form.</p>
        : <div ref={container} role="region" aria-label={itinerary ? "Map of tour stops" : "Map of Bolinao ride places"}
        className={`isolate w-full overflow-hidden rounded-2xl border border-line bg-primary-soft ${itinerary ? "h-72 sm:h-96" : "aspect-square"}`} />}
      {itinerary && places && itinerary.some((id) => !hasPin(id)) && <p className="text-sm text-muted">Some itinerary stops do not have map pins.</p>}
      {missingPin && <p className="text-sm text-muted">Some selected places have no map pin yet. You can still choose them in the trip form.</p>}
    </>
  );
}
