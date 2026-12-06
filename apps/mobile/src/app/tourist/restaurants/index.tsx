import { ServiceLaunchGate } from '@/components/service-launch-gate';
import { RestaurantsScreen } from '@/features/restaurants/restaurants-screen';

export default function Route() {
  return <ServiceLaunchGate service="restaurants"><RestaurantsScreen /></ServiceLaunchGate>;
}
