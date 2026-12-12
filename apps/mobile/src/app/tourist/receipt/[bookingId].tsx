import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { BookingReceiptScreen } from '@/features/booking/booking-receipt-screen';

export default function Route() {
  const { bookingId } = useLocalSearchParams<{ bookingId: Id<'bookings'> }>();
  return <BookingReceiptScreen source={{ kind: 'booking', transactionId: bookingId }} />;
}
