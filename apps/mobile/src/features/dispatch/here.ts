import * as Location from 'expo-location';

/** Where this phone is now, for an action that needs it, or why it is not known. Gives up after 15 seconds. */
export async function whereAmI(): Promise<{ lat: number; lng: number } | 'denied' | 'unavailable'> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return 'denied';
  const fix = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 15_000)),
  ]);
  return fix ? { lat: fix.coords.latitude, lng: fix.coords.longitude } : 'unavailable';
}
