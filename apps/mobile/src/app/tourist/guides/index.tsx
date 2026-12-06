import { ServiceLaunchGate } from '@/components/service-launch-gate';
import { GuidesScreen } from '@/features/guides/guides-screen';

export default function Route() {
  return <ServiceLaunchGate service="guides"><GuidesScreen /></ServiceLaunchGate>;
}
