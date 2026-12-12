export type MapPoint = { id: string; lat: number; lng: number; color: string; label: string };
export type LiveMapProps = { points: MapPoint[]; height?: number };

export const LIVE_MAP_STYLE = process.env.EXPO_PUBLIC_LIVE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
export const BOLINAO_CENTER: [number, number] = [119.848, 16.365];

export function mapBounds(points: MapPoint[]): [number, number, number, number] {
  const positions = points.length ? points : [{ lng: BOLINAO_CENTER[0], lat: BOLINAO_CENTER[1] }];
  const lngs = positions.map((point) => point.lng);
  const lats = positions.map((point) => point.lat);
  return [Math.min(...lngs) - 0.002, Math.min(...lats) - 0.002, Math.max(...lngs) + 0.002, Math.max(...lats) + 0.002];
}
