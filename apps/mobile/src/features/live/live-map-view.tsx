import { LiveMapStatus } from './live-map-status';
import type { LiveMapProps } from './live-map-data';

export function LiveMapView({ height }: LiveMapProps) {
  return <LiveMapStatus height={height} message="Map available on Android, iOS and web." />;
}
