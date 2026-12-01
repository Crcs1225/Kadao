import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { StayCheckoutScreen } from '@/features/resorts/stay-checkout-screen';

export default function Route() {
  const { stayId } = useLocalSearchParams<{ stayId: Id<'resortBookings'> }>();
  return <StayCheckoutScreen stayId={stayId} />;
}
