import { router, Stack, type ErrorBoundaryProps } from 'expo-router';

import { RoleGate } from '@/components/domain/role-gate';
import { Button, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <Screen className="px-6">
      <Text weight="extrabold" className="mt-24 text-2xl">
        Something went wrong
      </Text>
      <Text className="mt-2 text-muted">{errorMessage(error)}</Text>
      <Button title="Try again" className="mt-8" onPress={() => void retry()} />
      <Button title="Back" variant="outline" className="mt-3" onPress={() => router.replace('/')} />
    </Screen>
  );
}

export default function DriverLayout() {
  return (
    <RoleGate role="driver">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF4F4' } }} />
    </RoleGate>
  );
}
