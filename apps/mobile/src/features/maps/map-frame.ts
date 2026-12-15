import type { TripPoint } from '@kadao/core';
import { MAP_STYLE_URL } from '@kadao/ui';

export const MAP_STYLE = process.env.EXPO_PUBLIC_MAP_STYLE_URL || MAP_STYLE_URL;
export const BOLINAO: [number, number] = [119.848, 16.365];
export const MAP_PADDING = { top: 56, right: 40, bottom: 36, left: 40 };
export const MAX_ZOOM = 17;
/** Room kept under a chosen pin, for the card that opens over the map. */
export const CARD_SPACE = 200;

/**
 * [west, south, east, north] around the points, with a margin: close points end at street level instead of
 * one building, and the box shrinks as a driver nears the stop, so the camera zooms in with them.
 */
export function frameBounds(points: TripPoint[]): [number, number, number, number] | null {
  if (!points.length) return null;
  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  const [west, south, east, north] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  const margin = Math.max(0.0015, Math.min(0.002, Math.max(east - west, north - south) * 0.12));
  return [west - margin, south - margin, east + margin, north + margin];
}

/** A short key for bounds, so the camera moves only when the box changes by about a metre or more. */
export const boundsKey = (b: [number, number, number, number] | null) => (b ? b.map((n) => n.toFixed(5)).join(',') : '');
