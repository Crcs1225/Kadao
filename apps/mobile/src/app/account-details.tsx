import { useConvexAuth } from 'convex/react';
import { Redirect } from 'expo-router';

import { LoadingState, Screen } from '@/components/ui';
import { AccountScreen } from '@/features/account/account-screen';

export default function Route() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  if (isLoading) return <Screen><LoadingState label="Opening account…" /></Screen>;
  if (!isAuthenticated) return <Redirect href="/sign-in" />;
  return <AccountScreen />;
}
