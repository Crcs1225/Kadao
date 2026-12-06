import { ServiceLaunchGate } from '@/components/service-launch-gate';
import { ResortsScreen } from '@/features/resorts/resorts-screen';

export default function Route() {
  return <ServiceLaunchGate service="stays"><ResortsScreen /></ServiceLaunchGate>;
}
