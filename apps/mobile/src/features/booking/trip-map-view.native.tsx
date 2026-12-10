import type { TripPoint } from '@kadao/core';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import { Text } from '@/components/ui';

export type TripPin = { id: string; title: string; color: string; lat: number; lng: number };

const coordinate = (pin: TripPoint) => ({ latitude: pin.lat, longitude: pin.lng });

type Props = { pins: TripPin[]; direction?: TripPoint[]; follow?: TripPoint | null };

/**
 * Android needs a Google Maps key in the build: without one, opening the map closes the app. Set
 * EXPO_PUBLIC_ANDROID_MAPS=true only for builds that have the key (R-22); others name the places instead.
 */
const hasMap = Platform.OS !== 'android' || process.env.EXPO_PUBLIC_ANDROID_MAPS === 'true';

export function TripMapView(props: Props) {
  if (hasMap) return <LiveMap {...props} />;
  return <Text className="text-sm text-muted">{props.pins.map((pin) => pin.title).join(' · ') || 'Waiting for a map location.'}</Text>;
}

function LiveMap({ pins, direction, follow }: Props) {
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [following, setFollowing] = useState(true);
  const framed = useRef('');
  const pinIds = pins.map((pin) => pin.id).join(',');
  const lat = follow?.lat;
  const lng = follow?.lng;
  const lastFollow = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !pins.length) return;
    const followKey = following && lat !== undefined && lng !== undefined ? `${lat},${lng}` : null;
    const shouldFollow = followKey !== null && followKey !== lastFollow.current;
    lastFollow.current = followKey;
    if (framed.current !== pinIds) {
      framed.current = pinIds;
      if (pins.length === 1) {
        map.current?.animateToRegion({ ...coordinate(pins[0]!), latitudeDelta: 0.035, longitudeDelta: 0.035 });
      } else {
        map.current?.fitToCoordinates(pins.map(coordinate), {
          edgePadding: { top: 40, right: 40, bottom: 40, left: 40 }, animated: true,
        });
      }
    } else if (shouldFollow && lat !== undefined && lng !== undefined) {
      map.current?.animateCamera({ center: { latitude: lat, longitude: lng } }, { duration: 500 });
    }
  }, [ready, pins, pinIds, following, lat, lng]);

  return <View className="h-60 overflow-hidden rounded-2xl bg-primary-soft">
    <MapView ref={map} style={StyleSheet.absoluteFill} onMapReady={() => setReady(true)} onPanDrag={() => setFollowing(false)}
      initialRegion={{ latitude: 16.365, longitude: 119.848, latitudeDelta: 0.18, longitudeDelta: 0.18 }}>
      {direction && <Polyline coordinates={direction.map(coordinate)} strokeColor="#2868d4" strokeWidth={4} lineDashPattern={[8, 8]} />}
      {pins.map((pin) => <Marker key={pin.id} coordinate={coordinate(pin)} title={pin.title} pinColor={pin.color} />)}
    </MapView>
    {follow && <Pressable accessibilityRole="button" accessibilityState={{ selected: following }}
      className="absolute bottom-3 right-3 rounded-full bg-white px-4 py-2"
      onPress={() => setFollowing((value) => !value)}>
      <Text weight="bold" className="text-sm text-ink">{following ? 'Following trip' : 'Follow trip'}</Text>
    </Pressable>}
  </View>;
}
