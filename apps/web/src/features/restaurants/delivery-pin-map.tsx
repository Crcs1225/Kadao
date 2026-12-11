"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { inServiceArea } from "@kadao/core";
import { LocateFixed, MapPin, X } from "lucide-react";
import { Marker, type Map as LibreMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { createBaseMap } from "@/features/maps/base-map";

type Pin = { lat: number; lng: number };

/**
 * Optional map pin for a delivery address: tap the map, drag the pin, or use the phone's location.
 * The written address stays required; the pin only helps the rider find the place.
 */
export function DeliveryPinMap({ pin, onChange }: { pin: Pin | null; onChange: (pin: Pin | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const view = useRef<LibreMap | null>(null);
  const pinMarker = useRef<Marker | null>(null);
  const change = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => { change.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!container.current) return;
    let m: LibreMap;
    try {
      m = createBaseMap(container.current, { zoom: 13, scrollZoom: false });
    } catch {
      const id = window.setTimeout(() => setUnavailable(true), 0);
      return () => window.clearTimeout(id);
    }
    m.on("click", (e) => change.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    view.current = m;
    return () => { m.remove(); view.current = null; pinMarker.current = null; };
  }, []);

  // Keep the marker in step with the chosen pin.
  useEffect(() => {
    const m = view.current;
    if (!m) return;
    if (!pin) {
      pinMarker.current?.remove();
      pinMarker.current = null;
      return;
    }
    if (!pinMarker.current) {
      const mk = new Marker({ draggable: true, color: "#3A86FF" }).setLngLat([pin.lng, pin.lat]).addTo(m);
      mk.getElement().setAttribute("aria-label", "Delivery pin");
      mk.getElement().title = "Delivery pin";
      mk.on("dragend", () => {
        const p = mk.getLngLat();
        change.current({ lat: p.lat, lng: p.lng });
      });
      pinMarker.current = mk;
    } else pinMarker.current.setLngLat([pin.lng, pin.lat]);
  }, [pin]);

  function locate() {
    if (!navigator.geolocation) {
      setProblem("This browser cannot share its location. Tap the map instead.");
      return;
    }
    setLocating(true);
    setProblem(null);
    navigator.geolocation.getCurrentPosition((p) => {
      setLocating(false);
      const next = { lat: p.coords.latitude, lng: p.coords.longitude };
      if (!inServiceArea(next.lat, next.lng)) {
        setProblem("Your location is outside the Philippines. Tap the map instead.");
        return;
      }
      onChange(next);
      view.current?.jumpTo({ center: [next.lng, next.lat], zoom: 17 });
    }, () => {
      setLocating(false);
      setProblem("Location is off or was not allowed. Tap the map instead.");
    }, { enableHighAccuracy: true, timeout: 15_000 });
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink"><MapPin size={15} className="text-primary" aria-hidden />Map pin <span className="font-normal text-muted">(optional)</span></span>
        <span className="flex gap-2">
          <button type="button" onClick={locate} disabled={locating} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-ink hover:border-primary disabled:opacity-60">
            <LocateFixed size={14} aria-hidden />{locating ? "Finding you…" : "Use my location"}
          </button>
          {pin ? <button type="button" onClick={() => onChange(null)} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-white px-3 text-xs font-semibold text-ink hover:border-danger"><X size={14} aria-hidden />Remove pin</button> : null}
        </span>
      </div>
      {unavailable ? <p role="status" className="text-sm text-muted">The map needs WebGL. Use your location, or just write the address.</p> : <div ref={container} className="isolate h-56 w-full overflow-hidden rounded-2xl border border-line" role="application" aria-label="Map: tap where the order should be delivered" />}
      <p className="text-xs text-muted" aria-live="polite">{problem ?? (pin ? "Pin set. Drag it to adjust." : "Tap the map where the rider should bring the order.")}</p>
    </div>
  );
}
