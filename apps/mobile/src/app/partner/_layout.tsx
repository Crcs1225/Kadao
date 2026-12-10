import { router, Stack, type ErrorBoundaryProps } from 'expo-router';

import { ErrorScreen } from '@/components/ui';
import { SignedInGate } from '@/features/auth/signed-in-gate';
import { errorMessage } from '@/lib/format';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorScreen message={errorMessage(error)} onRetry={() => void retry()} onHome={() => router.replace('/')} />;
}

export default function PartnerLayout() {
  return (
    <SignedInGate>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF4F4' } }} />
    </SignedInGate>
  );
}
