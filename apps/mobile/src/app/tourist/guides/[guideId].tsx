import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { GuideScreen } from '@/features/guides/guide-screen';

export default function Route() {
  const { guideId } = useLocalSearchParams<{ guideId: Id<'guides'> }>();
  return <GuideScreen guideId={guideId} />;
}
