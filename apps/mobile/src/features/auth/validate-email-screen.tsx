import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useCompleteSignUpWithEmailPassword } from '@convex-dev/auth/methods/email-password/react';
import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, MessageScreen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

import { describeAuthError } from './auth-errors';
import { linkProfile } from './pending-name';

/** Opened from the sign-up email (kadao://validate-email?code=…): confirms the email and signs in. */
export function ValidateEmailScreen({ code }: { code?: string }) {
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
  return <MessageScreen title="Couldn't confirm your email" actions={<Button title="Back to sign in" onPress={() => router.replace('/sign-in')} />}>{message}</MessageScreen>;
}
