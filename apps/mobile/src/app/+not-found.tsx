import { router, Stack } from 'expo-router';

import { Button, Screen, Text } from '@/components/ui';

/** A kadao:// link to a screen that does not exist (old or mistyped). */
export default function NotFound() {
  return (
    <Screen className="px-6">
      <Stack.Screen options={{ headerShown: false }} />
      <Text weight="extrabold" className="mt-24 text-2xl">
        Page not found
      </Text>
      <Text className="mt-2 text-muted">The link may be old or mistyped.</Text>
      <Button title="Go to Kadao" className="mt-8" onPress={() => router.replace('/')} />
    </Screen>
  );
}
