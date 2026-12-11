import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { GuideCheckoutScreen } from '@/features/guides/guide-checkout-screen';

export default function Route() {
  const { guideBookingId } = useLocalSearchParams<{ guideBookingId: Id<'guideBookings'> }>();
  return <GuideCheckoutScreen guideBookingId={guideBookingId} />;
}
