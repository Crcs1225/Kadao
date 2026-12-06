import { ServiceLaunchGate } from '@/components/service-launch-gate';
import { useLocalSearchParams } from 'expo-router';

import { RestaurantScreen } from '@/features/restaurants/restaurant-screen';

export default function Route() {
  const { restaurantId } = useLocalSearchParams<{ restaurantId: string }>();
  return <ServiceLaunchGate service="restaurants"><RestaurantScreen restaurantId={restaurantId} /></ServiceLaunchGate>;
}
