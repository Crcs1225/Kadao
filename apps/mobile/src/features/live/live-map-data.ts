export type MapPoint = { id: string; lat: number; lng: number; color: string; label: string };
export type LiveMapProps = { points: MapPoint[]; height?: number };

export const LIVE_MAP_STYLE = process.env.EXPO_PUBLIC_LIVE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
export const BOLINAO_CENTER: [number, number] = [119.848, 16.365];

export function mapBounds(points: MapPoint[]): [number, number, number, number] {
  const positions = points.length ? points : [{ lng: BOLINAO_CENTER[0], lat: BOLINAO_CENTER[1] }];
  const lngs = positions.map((point) => point.lng);
  const lats = positions.map((point) => point.lat);
  const west = Math.min(...lngs);
  const south = Math.min(...lats);
  const east = Math.max(...lngs);
  const north = Math.max(...lats);
  const margin = Math.max(0.0015, Math.min(0.002, Math.max(east - west, north - south) * 0.12));
  return [west - margin, south - margin, east + margin, north + margin];
}
