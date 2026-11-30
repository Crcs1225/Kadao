"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { GeolocateControl, LngLatBounds, Map as LibreMap, Marker, NavigationControl } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

type Point = { lat: number; lng: number };
type MapPoints = { pickup: Point | null; dropoff: Point | null; driver: Point | null };
type Pin = keyof MapPoints;
const labels: Record<Pin, string> = { pickup: "Pickup", dropoff: "Drop-off", driver: "Driver" };
const colors: Record<Pin, string> = { pickup: "#6753c9", dropoff: "#3A86FF", driver: "#16845b" };
const kinds = ["pickup", "dropoff", "driver"] as const;

/** `driverLabel` names the moving pin ("Driver" for rides, "Rider" for restaurant deliveries). */
export function LiveTripMap({ pickup, dropoff, driver, driverLabel = "Driver" }: MapPoints & { driverLabel?: string }) {
  const label = (kind: Pin) => (kind === "driver" ? driverLabel : labels[kind]);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const markers = useRef<Partial<Record<Pin, Marker>>>({});
  const framedDriver = useRef(false);
  const framedEndpoints = useRef(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    let view: LibreMap | undefined;
    try {
      const tiles = process.env.NEXT_PUBLIC_RIDE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
      view = new LibreMap({
        container: container.current, center: [119.848, 16.365], zoom: 12,
        scrollZoom: false, dragRotate: false, maxZoom: 19,
        style: {
          version: 8,
          sources: { basemap: { type: "raster", tiles: [tiles], tileSize: 256, maxzoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' } },
          layers: [{ id: "basemap", type: "raster", source: "basemap" }],
        },
      });
      view.addControl(new NavigationControl({ showCompass: false }));
      view.addControl(new GeolocateControl({ trackUserLocation: true, positionOptions: { enableHighAccuracy: true } }));
      map.current = view;
    } catch {
      view?.remove();
      // The trip information and location status remain available without WebGL.
      const id = window.setTimeout(() => setUnavailable(true), 0);
      return () => window.clearTimeout(id);
    }
    return () => {
      for (const marker of Object.values(markers.current)) marker.remove();
      markers.current = {};
      framedDriver.current = false;
      framedEndpoints.current = false;
      view.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const view = map.current;
    if (!view) return;
    const points = { pickup, dropoff, driver };
    const bounds = new LngLatBounds();
    for (const kind of kinds) {
      const point = points[kind];
      if (!point) {
        markers.current[kind]?.remove();
        delete markers.current[kind];
        continue;
      }
      const position: [number, number] = [point.lng, point.lat];
      bounds.extend(position);
      const marker = markers.current[kind] ?? new Marker({ color: colors[kind] })
        .setLngLat(position).addTo(view);
      const name = kind === "driver" ? driverLabel : labels[kind];
      marker.getElement().setAttribute("aria-label", name);
      marker.getElement().title = name;
      marker.setLngLat(position);
      markers.current[kind] = marker;
    }

    if (!bounds.isEmpty() && (!framedEndpoints.current || (driver && !framedDriver.current))) {
      view.fitBounds(bounds, { padding: 44, maxZoom: 15, duration: 0 });
      framedEndpoints.current = true;
      framedDriver.current = Boolean(driver);
    }
  }, [pickup, dropoff, driver, driverLabel]);

  if (unavailable) return <p role="status" className="text-sm text-muted">The live map needs WebGL. Trip details are still available below.</p>;

  return (
    <div className="space-y-2">
      <div ref={container} role="region" aria-label="Live trip map" className="isolate h-64 overflow-hidden rounded-2xl border border-line bg-primary-soft sm:h-80" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul aria-label="Map pins" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {kinds.filter((kind) => ({ pickup, dropoff, driver })[kind]).map((kind) => (
            <li key={kind} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: colors[kind] }} /> {label(kind)}
            </li>
          ))}
        </ul>
        {driver && <button type="button" className="min-h-10 text-sm font-bold text-ink underline"
          onClick={() => map.current?.jumpTo({ center: [driver.lng, driver.lat], zoom: 15 })}>Center on {driverLabel.toLowerCase()}</button>}
      </div>
    </div>
  );
}
