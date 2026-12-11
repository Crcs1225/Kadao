import { ServiceLaunchGate } from '@/components/service-launch-gate';
import type { TripType } from '@kadao/core';
import { useLocalSearchParams } from 'expo-router';

import { BookRideScreen } from '@/features/booking/book-ride-screen';

export default function Route() {
  const { to, trip, route } = useLocalSearchParams<{ to?: string; trip?: TripType; route?: string }>();
  return <ServiceLaunchGate service="rides"><BookRideScreen to={to} trip={trip} route={route} /></ServiceLaunchGate>;
}
