import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { ReportScreen } from '@/features/safety/report-screen';

export default function Route() {
  const { bookingId } = useLocalSearchParams<{ bookingId: Id<'bookings'> }>();
  return <ReportScreen bookingId={bookingId} />;
}
