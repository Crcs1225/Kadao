import { useConvexAuth } from 'convex/react';
import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { StartScreen } from '@/features/offline/start-screen';
import { useProfile } from '@/lib/session';

/**
 * Guard for a role's area of the app. Signed out → sign-in. A different role, a suspended
 * account or a profile that is not linked yet → the entry gate, which knows what to show.
 * The server still checks every call; this only keeps people out of screens that cannot work.
 */
export function RoleGate({ role, children }: { role: 'tourist' | 'driver' | 'guide' | 'resort' | 'restaurant'; children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useProfile();
  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  if (isLoading || profile === undefined) {
    return <StartScreen />;
  }
  if (profile === null || profile.suspended || profile.activeRole !== role) return <Redirect href="/" />;
  if (profile.onboardingPending) return <Redirect href="/account-setup" />;
  return children;
}
