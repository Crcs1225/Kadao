import { colors } from '@kadao/ui';
import { Image } from 'expo-image';
import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

import { Text } from '@/components/ui';

export type MapPoint = { lat: number; lng: number; color: string; label: string };

const TILE = 256;
const TILES = process.env.EXPO_PUBLIC_RIDE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const BOLINAO = { lat: 16.365, lng: 119.848 };

/** Web Mercator world pixel of a point at zoom `z`. */
function worldPx(lat: number, lng: number, z: number) {
  const scale = TILE * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
}

/** The highest zoom (17 down to 11) at which every point fits with a margin. */
function fitZoom(points: MapPoint[], w: number, h: number) {
  for (let z = 17; z > 11; z--) {
    const px = points.map((p) => worldPx(p.lat, p.lng, z));
    const spanX = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
    const spanY = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
    if (spanX <= w - 64 && spanY <= h - 64) return z;
  }
  return 11;
}

/**
 * A light map without a native map module: OpenStreetMap tiles laid out for the points' area, with
 * a dot per point. It redraws when the points move (live positions arrive every few seconds).
 */
export function TileMap({ points, height = 260 }: { points: MapPoint[]; height?: number }) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const shown = points.length ? points : [{ ...BOLINAO, color: colors.faint, label: 'Bolinao' }];
  const z = width ? fitZoom(shown, width, height) : 14;
  const px = shown.map((p) => worldPx(p.lat, p.lng, z));
  const cx = (Math.min(...px.map((p) => p.x)) + Math.max(...px.map((p) => p.x))) / 2;
  const cy = (Math.min(...px.map((p) => p.y)) + Math.max(...px.map((p) => p.y))) / 2;
  const left = cx - width / 2;
  const top = cy - height / 2;
  const tiles: { x: number; y: number }[] = [];
  if (width) {
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx++) {
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height) / TILE); ty++) tiles.push({ x: tx, y: ty });
    }
  }
  const max = 2 ** z;
  return (
    <View onLayout={onLayout} style={{ height }} className="overflow-hidden rounded-card border border-line bg-line" accessibilityLabel={`Map showing ${shown.map((p) => p.label).join(', ')}`}>
      {tiles.map((t) => (
        <Image
          key={`${z}/${t.x}/${t.y}`}
          source={{ uri: TILES.replace('{z}', String(z)).replace('{x}', String(((t.x % max) + max) % max)).replace('{y}', String(t.y)) }}
          style={{ position: 'absolute', left: t.x * TILE - left, top: t.y * TILE - top, width: TILE, height: TILE }}
          cachePolicy="memory-disk"
        />
      ))}
      {points.map((p, i) => (
        <View key={`${p.label}-${i}`} style={{ position: 'absolute', left: px[i]!.x - left - 9, top: px[i]!.y - top - 9 }} className="items-center">
          <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: p.color, borderWidth: 3, borderColor: colors.white }} />
          <View className="mt-1 rounded-full bg-white/90 px-2 py-0.5"><Text weight="bold" className="text-[10px]">{p.label}</Text></View>
        </View>
      ))}
      <View className="absolute bottom-0 right-0 bg-white/80 px-1.5"><Text className="text-[9px] text-muted">© OpenStreetMap contributors</Text></View>
    </View>
  );
}
