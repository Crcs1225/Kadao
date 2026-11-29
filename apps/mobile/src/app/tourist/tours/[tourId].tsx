import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { TourDetailScreen } from '@/features/tours/tour-detail-screen';

export default function Route() {
  const { tourId } = useLocalSearchParams<{ tourId: Id<'tours'> }>();
  return <TourDetailScreen tourId={tourId} />;
}
