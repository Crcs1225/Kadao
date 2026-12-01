"use client";

import "leaflet/dist/leaflet.css";

import { inServiceArea } from "@kadao/core";
import { divIcon, map, marker, tileLayer, type LatLngTuple, type Map as LeafletMap, type Marker } from "leaflet";
import { LocateFixed, MapPin, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Pin = { lat: number; lng: number };
const BOLINAO: LatLngTuple = [16.365, 119.848];
const pinIcon = divIcon({ className: "rounded-full border-[3px] border-white bg-primary shadow-md", iconSize: [22, 22], iconAnchor: [11, 11] });

/**
 * Optional map pin for a delivery address: tap the map, drag the pin, or use the phone's location.
 * The written address stays required; the pin only helps the rider find the place.
 */
export function DeliveryPinMap({ pin, onChange }: { pin: Pin | null; onChange: (pin: Pin | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const view = useRef<LeafletMap | null>(null);
  const pinMarker = useRef<Marker | null>(null);
  const change = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { change.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!container.current) return;
    const m = map(container.current, { scrollWheelZoom: false }).setView(BOLINAO, 13);
    tileLayer(process.env.NEXT_PUBLIC_RIDE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    m.on("click", (e) => change.current({ lat: e.latlng.lat, lng: e.latlng.lng }));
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
      const mk = marker([pin.lat, pin.lng], { draggable: true, icon: pinIcon, title: "Delivery pin", alt: "Delivery pin" }).addTo(m);
      mk.on("dragend", () => {
        const p = mk.getLatLng();
        change.current({ lat: p.lat, lng: p.lng });
      });
      pinMarker.current = mk;
    } else pinMarker.current.setLatLng([pin.lat, pin.lng]);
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
      view.current?.setView([next.lat, next.lng], 17);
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
      <div ref={container} className="z-0 h-56 w-full overflow-hidden rounded-2xl border border-line" role="application" aria-label="Map: tap where the order should be delivered" />
      <p className="text-xs text-muted" aria-live="polite">{problem ?? (pin ? "Pin set. Drag it to adjust." : "Tap the map where the rider should bring the order.")}</p>
    </div>
  );
}
