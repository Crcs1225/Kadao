import { router, Stack, type ErrorBoundaryProps } from 'expo-router';

import { ErrorScreen } from '@/components/ui';
import { RoleGate } from '@/features/auth/role-gate';
import { errorMessage } from '@/lib/format';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorScreen message={errorMessage(error)} onRetry={() => void retry()} onHome={() => router.replace('/')} />;
}

export default function DriverLayout() {
  return (
    <RoleGate role="driver">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF4F4' } }} />
    </RoleGate>
  );
}
