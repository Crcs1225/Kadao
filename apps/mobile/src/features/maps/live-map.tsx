import { Text } from '@/components/ui';

import type { LiveMapProps } from './map-pin';

/** In a browser (development only) the places are named; the map itself is native (live-map.native.tsx). */
export function LiveMap({ pins }: LiveMapProps) {
  return <Text className="text-sm text-muted">{pins.map((pin) => pin.title).join(' · ') || 'Waiting for a map location.'}</Text>;
}
