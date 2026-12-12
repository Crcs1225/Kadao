import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { BookingDetailScreen } from '@/features/booking/booking-detail-screen';

export default function Route() {
  const { bookingId, paid } = useLocalSearchParams<{ bookingId: Id<'bookings'>; paid?: string }>();
  return <BookingDetailScreen bookingId={bookingId} paid={paid === '1'} />;
}
