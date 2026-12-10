import { MAP_STYLE_URL } from "@kadao/ui";
import { Map as LibreMap, NavigationControl, type MapOptions } from "maplibre-gl";

/** Longitude first, as MapLibre wants it. */
export const BOLINAO: [number, number] = [119.848, 16.365];

/**
 * The map every Kadao page uses: MapLibre with OpenStreetMap data from OpenFreeMap (see MAP_STYLE_URL; its
 * credit is added by the map). Throws when the browser has no WebGL: the caller shows its text instead.
 */
export function createBaseMap(container: HTMLElement, options: Partial<MapOptions> = {}): LibreMap {
  const view = new LibreMap({
    container, center: BOLINAO, zoom: 12, maxZoom: 19, dragRotate: false, pitchWithRotate: false,
    style: process.env.NEXT_PUBLIC_MAP_STYLE_URL || MAP_STYLE_URL, ...options,
  });
  view.touchZoomRotate.disableRotation();
  view.addControl(new NavigationControl({ showCompass: false }));
  return view;
}
