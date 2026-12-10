import { Redirect } from 'expo-router';

import { ClerkSignInScreen } from '@/features/auth/clerk-sign-in-screen';
import { SignInScreen } from '@/features/auth/sign-in-screen';
import { clerkKey, useSession } from '@/lib/auth';

export default function Route() {
  const { via } = useSession();
  if (via === 'clerk') return <Redirect href="/" />;
  return clerkKey ? <ClerkSignInScreen /> : <SignInScreen />;
}
