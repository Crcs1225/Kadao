import { Redirect, router, Stack, type ErrorBoundaryProps } from 'expo-router';
import { useConvexAuth } from 'convex/react';

import { Button, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

/** Friendly fallback instead of a red error screen (e.g. a booking link that isn't yours). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <Screen className="px-6">
      <Text weight="extrabold" className="mt-24 text-2xl">
        Something went wrong
      </Text>
      <Text className="mt-2 text-muted">{errorMessage(error)}</Text>
      <Button title="Try again" className="mt-8" onPress={() => void retry()} />
      <Button title="Back to Home" variant="outline" className="mt-3" onPress={() => router.replace('/tourist')} />
    </Screen>
  );
}

export default function TouristLayout() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF4F4' } }} />;
}
