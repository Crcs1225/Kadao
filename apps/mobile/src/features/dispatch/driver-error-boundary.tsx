import type { ErrorBoundaryProps } from 'expo-router';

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
    </Screen>
  );
}

