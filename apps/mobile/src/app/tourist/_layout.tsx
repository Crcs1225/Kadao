import { router, Stack, type ErrorBoundaryProps } from 'expo-router';

import { ErrorScreen } from '@/components/ui';
import { RoleGate } from '@/features/auth/role-gate';
import { errorMessage } from '@/lib/format';

/** Friendly fallback instead of a red error screen (e.g. a booking link that isn't yours). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorScreen message={errorMessage(error)} onRetry={() => void retry()} onHome={() => router.replace('/tourist')} />;
}

export default function TouristLayout() {
  return (
    <RoleGate role="tourist">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF4F4' } }} />
    </RoleGate>
  );
}
