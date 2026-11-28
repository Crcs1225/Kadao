import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useCompleteSignUpWithEmailPassword } from '@convex-dev/auth/methods/email-password/react';
import { useMutation } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { describeAuthError } from '@/lib/auth-errors';
import { errorMessage } from '@/lib/format';
import { linkProfile } from '@/lib/pending-name';

/** Opened from the sign-up email (kadao://validate-email?code=…): confirms the email and signs in. */
export default function ValidateEmail() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  if (!code) return <Failed message="This link is incomplete. Open the latest email from Kadao again." />;
  return <Complete emailCode={code} />;
}

function Complete({ emailCode }: { emailCode: string }) {
  const state = useCompleteSignUpWithEmailPassword(api.auth, { emailCode });
  const ensureProfile = useMutation(api.me.ensureProfile);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (state.status !== 'complete') return;
    linkProfile(ensureProfile)
      .then(() => router.replace('/'))
      .catch((e: unknown) => setLinkError(errorMessage(e)));
  }, [state.status, ensureProfile]);

  if (state.status === 'error') return <Failed message={describeAuthError(state.userError)} />;
  if (linkError) return <Failed message={linkError} />;
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-cream">
      <ActivityIndicator color={colors.primary} />
      <Text className="text-muted">Confirming your email…</Text>
    </View>
  );
}

function Failed({ message }: { message: string }) {
  return (
    <Screen className="px-6">
      <Text weight="extrabold" className="mt-24 text-2xl">
        {"Couldn't confirm your email"}
      </Text>
      <Text className="mt-2 text-muted">{message}</Text>
      <Button title="Back to sign in" variant="outline" className="mt-8" onPress={() => router.replace('/sign-in')} />
    </Screen>
  );
}
