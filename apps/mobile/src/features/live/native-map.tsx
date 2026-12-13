import { Camera, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { colors } from '@kadao/ui';
import { useEffect, useRef, useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Text } from '@/components/ui';

import { BOLINAO_CENTER, LIVE_MAP_STYLE, mapBounds, type LiveMapProps } from './live-map-data';

const PADDING = { top: 50, bottom: 44, left: 35, right: 35 };
const EMPTY_MAP_STYLE = { version: 8 as const, sources: {}, layers: [] };

export default function NativeMap({ points, height = 260 }: LiveMapProps) {
  const camera = useRef<CameraRef>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [west, south, east, north] = mapBounds(points);

  useEffect(() => {
    if (ready) camera.current?.fitBounds([west, south, east, north], { padding: PADDING, duration: 350 });
  }, [ready, west, south, east, north]);

  return (
    <Box style={{ height }} className="bg-cream" accessibilityLabel={`Live map: ${points.map((point) => point.label).join(', ') || 'Bolinao'}`}>
      <Map
        mapStyle={failed ? EMPTY_MAP_STYLE : LIVE_MAP_STYLE}
        androidView="texture"
        style={{ flex: 1 }}
        touchRotate={false}
        touchPitch={false}
        onDidFinishLoadingStyle={() => setReady(true)}
        onDidFailLoadingMap={() => { setReady(false); setFailed(true); }}>
        <Camera ref={camera} maxZoom={17} initialViewState={{ center: BOLINAO_CENTER, zoom: 12 }} />
        {points.map((point) => (
          <Marker key={point.id} id={point.id} lngLat={[point.lng, point.lat]} anchor="top" offset={[0, -8]}>
            <Box className="items-center" accessibilityLabel={point.label}>
              <Box style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: point.color, borderColor: colors.white, borderWidth: 2 }} />
              <Box className="rounded-full bg-white px-2 py-0.5">
                <Text weight="bold" className="text-[10px]">{point.label}</Text>
              </Box>
            </Box>
          </Marker>
        ))}
      </Map>
      {failed ? <Box className="absolute bottom-3 left-3 rounded-full bg-white px-2 py-1"><Text className="text-xs">Map background unavailable</Text></Box> : null}
    </Box>
  );
}
