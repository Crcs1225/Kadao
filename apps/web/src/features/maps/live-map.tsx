"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { TripPoint } from "@kadao/core";
import { LngLatBounds, Map as LibreMap, Marker, NavigationControl, type GeoJSONSource } from "maplibre-gl";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type MapPin = {
  /** Stable id: the map keeps one marker per id and moves it when the position changes. */
  id: string;
  label: string;
  color: string;
  lat: number;
  lng: number;
  /** Moving pins (people, vehicles) get a "center on" button. */
  live?: boolean;
};

/** Pin colors from the Kadao palette. */
export const PIN = {
  me: "#3A86FF",
  driver: "#16845b",
  rider: "#e85d75",
  pickup: "#6753c9",
  dropoff: "#0f172a",
  passenger: "#3A86FF",
} as const;

/**
 * Interactive map with live pins (OpenStreetMap tiles through MapLibre). Frames all pins the first
 * time and whenever a new pin appears; after that the user can pan and zoom freely.
 */
export function LiveMap({ pins, label = "Live map", className = "h-72 sm:h-96", direction, follow, overlay, onSelect }: { pins: MapPin[]; label?: string; className?: string; direction?: TripPoint[]; follow?: TripPoint | null; overlay?: ReactNode; onSelect?: (point: { lat: number; lng: number }) => void }) {
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const framed = useRef(new Set<string>());
  const [following, setFollowing] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    let view: LibreMap | undefined;
    const placed = markers.current;
    const seen = framed.current;
    try {
      const tiles = process.env.NEXT_PUBLIC_RIDE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
      view = new LibreMap({
        container: container.current, center: [119.848, 16.365], zoom: 12, dragRotate: false, maxZoom: 19, cooperativeGestures: true,
        style: {
          version: 8,
          sources: { basemap: { type: "raster", tiles: [tiles], tileSize: 256, maxzoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' } },
          layers: [{ id: "basemap", type: "raster", source: "basemap" }],
        },
      });
      view.addControl(new NavigationControl({ showCompass: false }));
      view.on("click", (event) => onSelectRef.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng }));
      view.on("dragstart", () => setFollowing(false));
      map.current = view;
    } catch {
      view?.remove();
      // Statuses and details stay available without WebGL.
      const id = window.setTimeout(() => setUnavailable(true), 0);
      return () => window.clearTimeout(id);
    }
    return () => {
      for (const marker of placed.values()) marker.remove();
      placed.clear();
      seen.clear();
      view.remove();
      map.current = null;
    };
  }, []);

  const followLat = follow?.lat;
  const followLng = follow?.lng;
  const lastFollow = useRef<string | null>(null);
  useEffect(() => {
    const view = map.current;
    if (!view) return;
    const followKey = following && followLat !== undefined && followLng !== undefined ? `${followLng},${followLat}` : null;
    const shouldFollow = followKey !== null && followKey !== lastFollow.current;
    lastFollow.current = followKey;
    const ids = new Set(pins.map((p) => p.id));
    for (const [id, marker] of markers.current) {
      if (!ids.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }
    let fresh = false;
    for (const pin of pins) {
      const position: [number, number] = [pin.lng, pin.lat];
      let marker = markers.current.get(pin.id);
      if (!marker) {
        marker = new Marker({ color: pin.color }).setLngLat(position).addTo(view);
        markers.current.set(pin.id, marker);
      }
      marker.setLngLat(position);
      marker.getElement().setAttribute("aria-label", pin.label);
      marker.getElement().title = pin.label;
      if (!framed.current.has(pin.id)) {
        framed.current.add(pin.id);
        fresh = true;
      }
    }
    if (fresh && pins.length) {
      const bounds = new LngLatBounds();
      for (const p of pins) bounds.extend([p.lng, p.lat]);
      view.fitBounds(bounds, { padding: 56, maxZoom: 16, duration: 600 });
    } else if (shouldFollow && followLat !== undefined && followLng !== undefined) {
      view.easeTo({ center: [followLng, followLat], duration: 500 });
    }
  }, [pins, following, followLat, followLng]);

  useEffect(() => {
    const view = map.current;
    if (!view) return;
    function update() {
      const data = {
        type: "FeatureCollection" as const,
        features: direction ? [{
          type: "Feature" as const, properties: {},
          geometry: { type: "LineString" as const, coordinates: direction.map((point) => [point.lng, point.lat]) },
        }] : [],
      };
      const source = view?.getSource<GeoJSONSource>("trip-direction");
      if (source) source.setData(data);
      else if (direction && view) {
        view.addSource("trip-direction", { type: "geojson", data });
        view.addLayer({ id: "trip-direction", type: "line", source: "trip-direction",
          paint: { "line-color": "#2868d4", "line-width": 4, "line-dasharray": [2, 2] } });
      }
    }
    if (view.getSource("trip-direction") || view.isStyleLoaded()) update();
    else view.on("load", update);
    return () => { view.off("load", update); };
  }, [direction]);

  if (unavailable) return <p role="status" className="text-sm text-muted">The live map needs WebGL. Statuses are still shown below.</p>;

  return (
    <div className="space-y-2">
      <div className="relative">
        <div ref={container} role="region" aria-label={label} className={`isolate overflow-hidden rounded-2xl border border-line bg-primary-soft ${className}`} />
        {overlay}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ul aria-label="Map pins" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {pins.map((p) => <li key={p.id} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ backgroundColor: p.color }} />{p.label}</li>)}
        </ul>
        <span className="ml-auto flex flex-wrap gap-2">
          {follow && <button type="button" aria-pressed={following} className="min-h-9 rounded-full border border-line bg-white px-3 text-xs font-bold text-ink"
            onClick={() => setFollowing((value) => !value)}>{following ? "Following trip" : "Follow trip"}</button>}
          {pins.filter((p) => p.live).map((p) => (
            <button key={p.id} type="button" className="min-h-9 rounded-full border border-line bg-white px-3 text-xs font-bold text-ink hover:border-primary"
              onClick={() => map.current?.flyTo({ center: [p.lng, p.lat], zoom: 16 })}>Center on {p.label.toLowerCase()}</button>
          ))}
        </span>
      </div>
    </div>
  );
}
