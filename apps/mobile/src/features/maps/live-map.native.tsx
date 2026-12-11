import { Camera, GeoJSONSource, Layer, Map as MapLibre, Marker, type CameraBoundsStop, type CameraCenterStop, type CameraRef, type CameraStop } from '@maplibre/maplibre-react-native';
import { colors, MAP_STYLE_URL } from '@kadao/ui';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';

import type { LiveMapProps, MapPin } from './map-pin';

const STYLE = process.env.EXPO_PUBLIC_MAP_STYLE_URL || MAP_STYLE_URL;
const BOLINAO: [number, number] = [119.848, 16.365];
const PADDING = { top: 56, right: 48, bottom: 32, left: 48 };

/** The view that shows every pin: centered on one, or framing several. */
function frame(pins: MapPin[]): CameraCenterStop | CameraBoundsStop {
  const [first] = pins;
  if (!first) return { center: BOLINAO, zoom: 11 };
  const lats = pins.map((p) => p.lat);
  const lngs = pins.map((p) => p.lng);
  const [west, south, east, north] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  // Pins on (almost) the same spot have no area to frame.
  if (east - west < 0.0005 && north - south < 0.0005) return { center: [first.lng, first.lat], zoom: 14 };
  return { bounds: [west, south, east, north], padding: PADDING };
}

/**
 * Live pins on an open map (MapLibre with OpenStreetMap data, no key). Frames all pins first and whenever one
 * appears or goes; then follows `follow` until the person moves the map. Pins still show if the map itself
 * cannot be loaded.
 */
export function LiveMap({ pins, direction, follow }: LiveMapProps) {
  const camera = useRef<CameraRef>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [following, setFollowing] = useState(true);
  const [initial] = useState(() => frame(pins));
  const framed = useRef('');
  const lastFollow = useRef<string | null>(null);
  const pinIds = pins.map((pin) => pin.id).join(',');
  const lat = follow?.lat;
  const lng = follow?.lng;

  useEffect(() => {
    if (state === 'loading' || !pins.length) return;
    // Moving the camera is a nicety: never an error for the person.
    const move = (stop: CameraStop) => { try { void camera.current?.setStop(stop).catch(() => undefined); } catch { /* the map is closing */ } };
    const followKey = following && lat !== undefined && lng !== undefined ? `${lat},${lng}` : null;
    const shouldFollow = followKey !== null && followKey !== lastFollow.current;
    lastFollow.current = followKey;
    if (framed.current !== pinIds) {
      framed.current = pinIds;
      move({ ...frame(pins), duration: 600, easing: 'ease' });
    } else if (shouldFollow && lat !== undefined && lng !== undefined) {
      move({ center: [lng, lat], duration: 500, easing: 'ease' });
    }
  }, [state, pins, pinIds, following, lat, lng]);

  return (
    <View className="gap-1">
      <View className="h-64 overflow-hidden rounded-2xl bg-primary-soft" accessibilityLabel={`Map showing ${pins.map((p) => p.title).join(', ') || 'Bolinao'}`}>
        <MapLibre
          style={StyleSheet.absoluteFill}
          mapStyle={STYLE}
          // Clips to the rounded corners and scrolls with the page on Android.
          androidView="texture"
          logo={false}
          touchRotate={false}
          touchPitch={false}
          onDidFinishLoadingMap={() => setState('ready')}
          onDidFailLoadingMap={() => setState('failed')}
          onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) setFollowing(false); }}>
          <Camera ref={camera} initialViewState={initial} maxZoom={18} />
          {direction && direction.length > 1 ? (
            <GeoJSONSource id="direction" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: direction.map((p) => [p.lng, p.lat]) } }}>
              <Layer id="direction-line" type="line" paint={{ 'line-color': '#2868d4', 'line-width': 4, 'line-dasharray': [2, 2] }} />
            </GeoJSONSource>
          ) : null}
          {pins.map((pin) => (
            <Marker key={pin.id} id={pin.id} lngLat={[pin.lng, pin.lat]} anchor="bottom">
              <View style={styles.pin} accessibilityLabel={pin.title}>
                <View style={styles.label}><Text weight="bold" className="text-[11px]" numberOfLines={1}>{pin.title}</Text></View>
                <View style={[styles.dot, { backgroundColor: pin.color }]} />
              </View>
            </Marker>
          ))}
        </MapLibre>
        {follow ? (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: following }} className="absolute right-3 top-3 min-h-10 justify-center rounded-full bg-white px-4" onPress={() => setFollowing((value) => !value)}>
            <Text weight="bold" className="text-sm text-ink">{following ? 'Following trip' : 'Follow trip'}</Text>
          </Pressable>
        ) : null}
      </View>
      {state === 'failed' ? <Text className="text-xs text-muted">The map could not be loaded. Positions still update.</Text> : null}
      <Text className="text-right text-[10px] text-muted">OpenFreeMap © OpenMapTiles · Data from OpenStreetMap</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pin: { alignItems: 'center' },
  label: { maxWidth: 140, borderRadius: 10, backgroundColor: colors.white, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 2 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: colors.white },
});
