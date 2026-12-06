import { ServiceLaunchGate } from '@/components/service-launch-gate';
import { useLocalSearchParams } from 'expo-router';

import { BookRideScreen } from '@/features/booking/book-ride-screen';

export default function Route() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  return <ServiceLaunchGate service="rides"><BookRideScreen to={to} /></ServiceLaunchGate>;
}
