import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useAuthActions } from '@convex-dev/auth/react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { linkProfile } from '@/features/auth/pending-name';
import { errorMessage } from '@/lib/format';

/** Entry gate: signed out → sign-in; signed in → the home of the active role. */
export default function Index() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.me.profile, isAuthenticated ? {} : 'skip');
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { signOut } = useAuthActions();
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && profile === null && !linkError) {
      linkProfile(ensureProfile).catch((e: unknown) => setLinkError(errorMessage(e)));
    }
  }, [isAuthenticated, profile, ensureProfile, linkError]);

  if (linkError) {
    return (
      <Screen className="px-6">
        <Text weight="extrabold" className="mt-24 text-2xl">
          {"Can't open your account"}
        </Text>
        <Text className="mt-2 text-muted">{linkError}</Text>
        <Button title="Sign out" variant="outline" className="mt-8" onPress={() => void signOut().then(() => setLinkError(null))} />
      </Screen>
    );
  }

  if (isLoading || (isAuthenticated && !profile)) {
    return (
      <View className="flex-1 items-center justify-center bg-cream">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (!isAuthenticated) return <Redirect href="/sign-in" />;

  if (profile!.suspended) {
    return (
      <Screen className="px-6">
        <Text weight="extrabold" className="mt-24 text-2xl">
          Account suspended
        </Text>
        <Text className="mt-2 text-muted">This account ({profile!.username}) cannot be used right now. Contact the TODA office or Kadao support.</Text>
        <Button title="Sign out" variant="outline" className="mt-8" onPress={() => void signOut()} />
      </Screen>
    );
  }

  switch (profile!.activeRole) {
    case 'tourist':
      return <Redirect href="/tourist" />;
    case 'driver':
      return <Redirect href="/driver" />;
    case 'guide':
      return <Redirect href="/guide" />;
    default:
      return (
        <Screen className="px-6">
          <Text weight="extrabold" className="mt-24 text-2xl">
            Use the web console
          </Text>
          <Text className="mt-2 text-muted">
            This account ({profile!.username}) is for the resort, TODA, admin or LGU console on the web.
          </Text>
          <Button title="Sign out" variant="outline" className="mt-8" onPress={() => void signOut()} />
        </Screen>
      );
  }
}
