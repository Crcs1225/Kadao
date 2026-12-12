import AsyncStorage from '@react-native-async-storage/async-storage';
import type { api } from '@kadao/backend/api';
import { useConvexConnectionState } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useEffect } from 'react';

const key = 'kadao.offline-guide.v1:' + process.env.EXPO_PUBLIC_CONVEX_URL;

type GuideSnapshot = {
  savedAt: number;
  town: string;
  places: { slug: string; name: string; description: string; hours: string }[];
  tours: { id: string; name: string; hours: number; stops: string[] }[];
};

/** Keep only public guide information. Prices and availability are checked online. */
export function useSaveOfflineGuide(
  tenantSlug: string,
  spots: FunctionReturnType<typeof api.catalog.spots> | undefined,
  tours: FunctionReturnType<typeof api.catalog.tours> | undefined,
) {
  const { isWebSocketConnected } = useConvexConnectionState();
  useEffect(() => {
    if (!isWebSocketConnected || !spots || !tours) return;
    const snapshot: GuideSnapshot = {
      savedAt: Date.now(),
      town: tenantSlug,
      places: spots.map(({ slug, name, description, openHours }) => ({ slug, name, description, hours: openHours })),
      tours: tours.map(({ _id, name, durationHours, stopNames }) => ({ id: _id, name, hours: durationHours, stops: stopNames })),
    };
    void AsyncStorage.setItem(key, JSON.stringify(snapshot)).catch(() => undefined);
  }, [tenantSlug, spots, tours, isWebSocketConnected]);
}

export async function readOfflineGuide(): Promise<GuideSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const snapshot = JSON.parse(raw) as GuideSnapshot | null;
    if (!snapshot || !Number.isFinite(snapshot.savedAt) || typeof snapshot.town !== 'string'
      || !Array.isArray(snapshot.places) || !Array.isArray(snapshot.tours)) return null;
    return snapshot;
  } catch {
    return null;
  }
}
