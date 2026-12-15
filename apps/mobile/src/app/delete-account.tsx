import { DeleteAccountScreen } from '@/features/account/delete-account-screen';
import { SignedInGate } from '@/features/auth/signed-in-gate';

/** For every role (app store rule): a driver, guide or owner is told how Kadao closes their account. */
export default function Route() {
  return <SignedInGate><DeleteAccountScreen /></SignedInGate>;
}
