import { ClerkSignInScreen } from '@/features/auth/clerk-sign-in-screen';
import { clerkKey } from '@/lib/auth';
import { SignInScreen } from '@/features/auth/sign-in-screen';

export default function Route() {
  return clerkKey ? <ClerkSignInScreen initialStep="forgot" /> : <SignInScreen initialMode="forgot" />;
}
