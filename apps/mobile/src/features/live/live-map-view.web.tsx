import 'maplibre-gl/dist/maplibre-gl.css';

import type { Map as BrowserMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';

import { BOLINAO_CENTER, LIVE_MAP_STYLE, mapBounds, type LiveMapProps } from './live-map-data';
import { LiveMapStatus } from './live-map-status';

export function LiveMapView({ points, height = 260 }: LiveMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<BrowserMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [west, south, east, north] = mapBounds(points);

  useEffect(() => {
    let disposed = false;
    let instance: BrowserMap | undefined;
    void import('maplibre-gl').then(({ Map }) => {
      if (disposed || !container.current) return;
      instance = new Map({
        container: container.current,
        style: LIVE_MAP_STYLE,
        center: BOLINAO_CENTER,
        zoom: 12,
        maxZoom: 17,
        cooperativeGestures: true,
      });
      instance.once('load', () => setMap(instance!));
      instance.on('error', () => {
        if (!instance?.isStyleLoaded()) setFailed(true);
      });
      instance.on('styledata', () => setFailed(false));
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => {
      disposed = true;
      instance?.remove();
    };
  }, []);

  useEffect(() => {
    map?.fitBounds([west, south, east, north], { padding: { top: 50, bottom: 44, left: 35, right: 35 }, maxZoom: 17, duration: 350 });
  }, [map, west, south, east, north]);

  useEffect(() => {
    if (!map) return;
    const data = {
      type: 'FeatureCollection' as const,
      features: points.map((point) => ({
        type: 'Feature' as const,
        id: point.id,
        geometry: { type: 'Point' as const, coordinates: [point.lng, point.lat] },
        properties: { color: point.color, label: point.label },
      })),
    };
    const source = map.getSource<import('maplibre-gl').GeoJSONSource>('kadao-live-points');
    if (source) {
      source.setData(data);
      return;
    }
    map.addSource('kadao-live-points', { type: 'geojson', data });
    map.addLayer({
      id: 'kadao-live-dots', type: 'circle', source: 'kadao-live-points',
      paint: { 'circle-radius': 8, 'circle-color': ['get', 'color'], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' },
    });
    map.addLayer({
      id: 'kadao-live-labels', type: 'symbol', source: 'kadao-live-points',
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.9] },
      paint: { 'text-halo-color': '#fff', 'text-halo-width': 2 },
    });
  }, [map, points]);

  return (
    <div style={{ height, position: 'relative' }} aria-label={`Live map: ${points.map((point) => point.label).join(', ') || 'Bolinao'}`}>
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
      {failed ? <LiveMapStatus height={height} message="Map background unavailable." /> : null}
    </div>
  );
}
