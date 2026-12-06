import { ServiceLaunchGate } from '@/components/service-launch-gate';
import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { GuideScreen } from '@/features/guides/guide-screen';

export default function Route() {
  const { guideId } = useLocalSearchParams<{ guideId: Id<'guides'> }>();
  return <ServiceLaunchGate service="guides"><GuideScreen guideId={guideId} /></ServiceLaunchGate>;
}
