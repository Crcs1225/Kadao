import { Stack, type ErrorBoundaryProps } from 'expo-router';

import { ErrorScreen } from '@/components/ui';
import { RoleGate } from '@/features/auth/role-gate';
import { errorMessage } from '@/lib/format';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorScreen message={errorMessage(error)} onRetry={() => void retry()} />;
}

export default function AdminLayout() {
  return (
    <RoleGate role="admin">
      <Stack screenOptions={{ headerShown: false }} />
    </RoleGate>
  );
}
