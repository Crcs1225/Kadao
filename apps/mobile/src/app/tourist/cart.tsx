import { ServiceLaunchGate } from '@/components/service-launch-gate';
import { CartScreen } from '@/features/restaurants/cart-screen';

export default function Route() {
  return <ServiceLaunchGate service="restaurants"><CartScreen /></ServiceLaunchGate>;
}
