import { ServiceLaunchGate } from '@/components/service-launch-gate';
import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { TourDetailScreen } from '@/features/tours/tour-detail-screen';

export default function Route() {
  const { tourId } = useLocalSearchParams<{ tourId: Id<'tours'> }>();
  return <ServiceLaunchGate service="rides"><TourDetailScreen tourId={tourId} /></ServiceLaunchGate>;
}
