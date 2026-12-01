import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { OrderScreen } from '@/features/restaurants/order-screen';

export default function Route() {
  const { orderId } = useLocalSearchParams<{ orderId: Id<'restaurantOrders'> }>();
  return <OrderScreen orderId={orderId} />;
}
