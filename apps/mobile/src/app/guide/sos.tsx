import { Header } from '@/components/ui';
import { SosScreen } from '@/features/safety/sos-screen';

export default function Route() {
  return <SosScreen withRides={false} header={<Header title="SOS" />} />;
}
