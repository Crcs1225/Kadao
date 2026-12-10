import { AccountScreen } from '@/features/account/account-screen';
import { SignedInGate } from '@/features/auth/signed-in-gate';

export default function Route() {
  return <SignedInGate><AccountScreen /></SignedInGate>;
}
