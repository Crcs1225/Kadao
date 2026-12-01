import { useLocalSearchParams } from 'expo-router';

import { RestaurantScreen } from '@/features/restaurants/restaurant-screen';

export default function Route() {
  const { restaurantId } = useLocalSearchParams<{ restaurantId: string }>();
  return <RestaurantScreen restaurantId={restaurantId} />;
}
