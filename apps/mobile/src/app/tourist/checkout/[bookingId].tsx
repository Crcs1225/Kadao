import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { CheckoutScreen } from '@/features/booking/checkout-screen';

export default function Route() {
  const { bookingId } = useLocalSearchParams<{ bookingId: Id<'bookings'> }>();
  return <CheckoutScreen bookingId={bookingId} />;
}
