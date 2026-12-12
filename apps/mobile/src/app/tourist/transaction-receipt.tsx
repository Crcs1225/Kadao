import { useLocalSearchParams } from 'expo-router';

import { BookingReceiptScreen } from '@/features/booking/booking-receipt-screen';

export default function Route() {
  const { kind, transactionId } = useLocalSearchParams<{ kind?: string; transactionId?: string }>();
  const validKind = kind === 'booking' || kind === 'stay' || kind === 'order' || kind === 'event' || kind === 'cashout';
  return <BookingReceiptScreen source={validKind && transactionId ? { kind, transactionId } : null} />;
}
