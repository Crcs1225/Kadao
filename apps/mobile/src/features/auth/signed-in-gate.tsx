import { useConvexAuth } from 'convex/react';
import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { StartScreen } from '@/features/offline/start-screen';
import { useProfile } from '@/lib/session';

/** For pages every role may open (own details, applying to work with Kadao). The server checks every call too. */
export function SignedInGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useProfile();
  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  if (isLoading || profile === undefined) return <StartScreen />;
  if (profile === null || profile.suspended) return <Redirect href="/" />;
  return children;
}
