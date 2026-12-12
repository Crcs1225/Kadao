import { lazy, Suspense } from 'react';
import { TurboModuleRegistry } from 'react-native';

import { useT } from '@/lib/i18n';

import { EmbeddedLiveMap } from './embedded-live-map';
import { LiveMapStatus } from './live-map-status';
import type { LiveMapProps } from './map-pin';

// Imported only when MapLibre Native is in the app: Expo Go does not have it and would fail on import.
const MapLibreLiveMap = lazy(() => import('./maplibre-live-map'));
const hasNativeMap = () => TurboModuleRegistry.get('MLRNCameraModule') != null;

/** MapLibre Native in Kadao builds; in Expo Go the same open map drawn in a web view. */
export function LiveMap(props: LiveMapProps) {
  const t = useT();
  if (!hasNativeMap()) return <EmbeddedLiveMap {...props} />;
  return (
    <Suspense fallback={<LiveMapStatus height={props.height ?? 256} message={t('Loading map…')} />}>
      <MapLibreLiveMap {...props} />
    </Suspense>
  );
}
