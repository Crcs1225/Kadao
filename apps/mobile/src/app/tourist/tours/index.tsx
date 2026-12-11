import { ServiceLaunchGate } from '@/components/service-launch-gate';
import { ToursScreen } from '@/features/tours/tours-screen';

export default function Route() {
  return <ServiceLaunchGate service="rides"><ToursScreen /></ServiceLaunchGate>;
}
