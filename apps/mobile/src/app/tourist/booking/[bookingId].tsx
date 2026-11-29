import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { BookingDetailScreen } from '@/features/booking/booking-detail-screen';

export default function Route() {
  const { bookingId } = useLocalSearchParams<{ bookingId: Id<'bookings'> }>();
  return <BookingDetailScreen bookingId={bookingId} />;
}
