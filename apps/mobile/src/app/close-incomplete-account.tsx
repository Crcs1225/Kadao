import { useConvexAuth } from 'convex/react';
import { Redirect } from 'expo-router';

import { DeleteAccountScreen } from '@/features/account/delete-account-screen';
import { useProfile } from '@/lib/session';

export default function Route() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useProfile();
  if (isLoading || (isAuthenticated && profile === undefined)) return null;
  if (!isAuthenticated) return <Redirect href="/sign-in" />;
  if (!profile?.onboardingPending || profile.suspended) return <Redirect href="/" />;
  return <DeleteAccountScreen />;
}
