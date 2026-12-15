import { Camera, GeoJSONSource, Layer, Map as MapLibre, Marker, type CameraBoundsStop, type CameraCenterStop, type CameraRef, type CameraStop } from '@maplibre/maplibre-react-native';
import { Flag, Hotel, MapPin as PickupIcon, UserRound, UtensilsCrossed } from 'lucide-react-native';
import { colors } from '@kadao/ui';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { Text } from '@/components/ui';
import { useT } from '@/lib/i18n';

import { BOLINAO, boundsKey, CARD_SPACE, frameBounds, MAP_PADDING, MAP_STYLE, MAX_ZOOM } from './map-frame';
import type { LiveMapProps, MapPin } from './map-pin';

/** The view that shows every pin: centered on one, or framing several. */
function frame(pins: MapPin[], fitAll: boolean): CameraCenterStop | CameraBoundsStop {
  const [first] = pins;
  if (!first) return { center: BOLINAO, zoom: 11 };
  const bounds = frameBounds(pins)!;
  // Pins on (almost) the same spot have no area to frame, unless the screen wants street level.
  if (!fitAll && bounds[2] - bounds[0] < 0.0035 && bounds[3] - bounds[1] < 0.0035) return { center: [first.lng, first.lat], zoom: 14 };
  return { bounds, padding: MAP_PADDING };
}

/**
 * Live pins on an open map (MapLibre with OpenStreetMap data, no key). Frames all pins first and whenever one
 * appears or goes (with `fitAll`, whenever one moves); then follows `follow` until the person moves the map.
 * Pins still show if the map itself cannot be loaded.
 */
export default function MapLibreLiveMap({ pins, direction, follow, fitAll = false, height = 256, fill, onPinPress, selectedId }: LiveMapProps) {
  const t = useT();
  const camera = useRef<CameraRef>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [following, setFollowing] = useState(true);
  const [initial] = useState(() => frame(pins, fitAll));
  const framed = useRef('');
  const lastFollow = useRef<string | null>(null);
  const frameKey = fitAll ? boundsKey(frameBounds(pins)) : pins.map((pin) => pin.id).join(',');
  const lat = follow?.lat;
  const lng = follow?.lng;

  useEffect(() => {
    if (state === 'loading' || !pins.length) return;
    // Moving the camera is a nicety: never an error for the person.
    const move = (stop: CameraStop) => { try { void camera.current?.setStop(stop).catch(() => undefined); } catch { /* the map is closing */ } };
    const followKey = following && lat !== undefined && lng !== undefined ? `${lat},${lng}` : null;
    const shouldFollow = followKey !== null && followKey !== lastFollow.current;
    lastFollow.current = followKey;
    if (framed.current !== frameKey && (following || !fitAll)) {
      framed.current = frameKey;
      move({ ...frame(pins, fitAll), duration: 600, easing: 'ease' });
    } else if (shouldFollow && lat !== undefined && lng !== undefined) {
      move({ center: [lng, lat], duration: 500, easing: 'ease' });
    }
  }, [state, pins, frameKey, fitAll, following, lat, lng]);

  // A chosen pin moves clear of its card.
  const chosen = pins.find((pin) => pin.id === selectedId);
  const chosenLat = chosen?.lat;
  const chosenLng = chosen?.lng;
  useEffect(() => {
    if (chosenLat === undefined || chosenLng === undefined) return;
    try { void camera.current?.setStop({ center: [chosenLng, chosenLat], padding: { top: 0, right: 0, bottom: CARD_SPACE, left: 0 }, duration: 350, easing: 'ease' }).catch(() => undefined); } catch { /* the map is closing */ }
  }, [chosenLat, chosenLng]);

  return (
    <Box className={fill ? undefined : 'gap-1'}>
      <Box style={{ height }} className={fill ? 'bg-primary-soft' : 'overflow-hidden rounded-2xl bg-primary-soft'} accessibilityLabel={t('Map showing {places}', { places: pins.map((p) => p.title).join(', ') || 'Bolinao' })}>
        <MapLibre
          style={StyleSheet.absoluteFill}
          mapStyle={MAP_STYLE}
          // Clips to the rounded corners and scrolls with the page on Android.
          androidView="texture"
          logo={false}
          touchRotate={false}
          touchPitch={false}
          onDidFinishLoadingMap={() => setState('ready')}
          onDidFailLoadingMap={() => setState('failed')}
          onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) setFollowing(false); }}>
          <Camera ref={camera} initialViewState={initial} maxZoom={MAX_ZOOM} />
          {direction && direction.length > 1 ? (
            <GeoJSONSource id="direction" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: direction.map((p) => [p.lng, p.lat]) } }}>
              <Layer id="direction-line" type="line" paint={{ 'line-color': colors.primary, 'line-width': 4, 'line-dasharray': [2, 2] }} />
            </GeoJSONSource>
          ) : null}
          {pins.map((pin) => {
            const Symbol = pin.symbol && markerIcons[pin.symbol];
            const selected = pin.id === selectedId;
            return (
            <Marker key={pin.id} id={pin.id} lngLat={[pin.lng, pin.lat]} anchor="bottom" onPress={onPinPress ? () => onPinPress(pin.id) : undefined}>
              <Box style={styles.pin} accessible={!!onPinPress} accessibilityRole={onPinPress ? 'button' : undefined} accessibilityState={onPinPress ? { selected } : undefined} accessibilityLabel={pin.title}>
                {!onPinPress || selected ? <Box style={styles.label}><Text weight="bold" className="text-[11px]" numberOfLines={1}>{pin.title}</Text></Box> : null}
                <Box style={[styles.dot, Symbol && styles.symbol, selected && styles.selected, { backgroundColor: pin.color }]}>
                  {Symbol ? <Symbol size={16} color={colors.white} /> : null}
                </Box>
              </Box>
            </Marker>
            );
          })}
        </MapLibre>
        {follow || fitAll ? (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: following }} className="absolute right-3 top-3 min-h-10 justify-center rounded-full bg-white px-4" onPress={() => { framed.current = ''; setFollowing((value) => !value); }}>
            <Text weight="bold" className="text-sm text-ink">{following ? t('Following trip') : t('Follow trip')}</Text>
          </Pressable>
        ) : null}
      </Box>
      {state === 'failed' ? <Text className="text-xs text-muted">{t('The map could not be loaded. Positions still update.')}</Text> : null}
      <Text className={fill ? 'absolute bottom-1 right-2 text-[11px] text-muted' : 'text-right text-[11px] text-muted'}>OpenFreeMap © OpenMapTiles · Data from OpenStreetMap</Text>
    </Box>
  );
}

const markerIcons = { person: UserRound, pickup: PickupIcon, destination: Flag, you: UserRound, place: PickupIcon, stay: Hotel, food: UtensilsCrossed };

const styles = StyleSheet.create({
  pin: { alignItems: 'center' },
  label: { maxWidth: 140, borderRadius: 10, backgroundColor: colors.white, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 2 },
  symbol: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  selected: { width: 44, height: 44, borderRadius: 22 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: colors.white },
});
