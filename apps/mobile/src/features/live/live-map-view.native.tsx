import { lazy, Suspense } from 'react';
import { TurboModuleRegistry } from 'react-native';

import type { LiveMapProps } from './live-map-data';
import { EmbeddedLiveMap } from './embedded-live-map';
import { LiveMapStatus } from './live-map-status';

const NativeMap = lazy(() => import('./native-map'));

export function LiveMapView(props: LiveMapProps) {
  if (!TurboModuleRegistry.get('MLRNCameraModule')) {
    return <EmbeddedLiveMap {...props} />;
  }
  return (
    <Suspense fallback={<LiveMapStatus height={props.height} message="Loading map…" />}>
      <NativeMap {...props} />
    </Suspense>
  );
}
