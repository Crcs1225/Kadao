import { ServiceLaunchGate } from '@/components/service-launch-gate';
import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { ResortDetailScreen } from '@/features/resorts/resort-detail-screen';

export default function Route() {
  const { resortId } = useLocalSearchParams<{ resortId: Id<'resorts'> }>();
  return <ServiceLaunchGate service="stays"><ResortDetailScreen resortId={resortId} /></ServiceLaunchGate>;
}
