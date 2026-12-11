import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useCompletePasswordRecovery } from '@convex-dev/auth/methods/email-password/react';
import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Card, ErrorText, MessageScreen, Screen, sky, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

import { PasswordInput, PasswordStrength, useNewPassword } from './password-field';
import { AuthHeader } from './auth-header';
import { describeAuthError } from './auth-errors';
import { linkProfile } from './pending-name';

/** Opened from the reset email (kadao://reset-password?code=…): choose a new password, then signed in. */
export function ResetPasswordScreen({ code }: { code?: string }) {
  if (!code) return <Failed message="This link is incomplete. Open the latest email from Kadao again." />;
  return <ChoosePassword emailCode={code} />;
}

function ChoosePassword({ emailCode }: { emailCode: string }) {
  const state = useCompletePasswordRecovery(api.auth, { emailCode });
  const ensureProfile = useMutation(api.me.ensureProfile);
  const pw = useNewPassword({});
  const [error, setError] = useState<string | null>(null);

  if (state.status === 'loading') {
    return (
      <View className="flex-1 items-center justify-center gap-3 bg-cream">
        <ActivityIndicator color={colors.primary} />
        <Text className="text-muted">Checking the link…</Text>
      </View>
    );
  }
  if (state.status === 'error') return <Failed message={describeAuthError(state.userError)} />;
  if (state.status === 'complete') return null;
  const ready = state;

  async function submit() {
    if (!pw.ready) return;
    setError(null);
    const result = await ready.completePasswordRecovery({ newPassword: pw.password });
    if (result.status !== 'complete') return setError(describeAuthError(result.userError));
    try {
      await linkProfile(ensureProfile);
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen topColor={sky()[0]}>
      <AuthHeader title="Choose a new password" />
      <Card className="mx-6 gap-4">
        <PasswordInput placeholder="New password" autoComplete="new-password" value={pw.password} onChangeText={pw.setPassword} />
        <PasswordInput placeholder="Repeat new password" autoComplete="new-password" value={pw.confirm} onChangeText={pw.setConfirm} onSubmitEditing={() => void submit()} />
        {pw.password.length > 0 ? <PasswordStrength check={pw.check} confirm={{ value: pw.confirm, matches: pw.matches }} /> : null}
        <ErrorText>{error}</ErrorText>
        <Button title="Save and sign in" loading={ready.pending} disabled={!pw.ready} onPress={() => void submit()} />
      </Card>
    </Screen>
  );
}

function Failed({ message }: { message: string }) {
  return <MessageScreen title="Couldn't reset your password" actions={<Button title="Back to sign in" onPress={() => router.replace('/sign-in')} />}>{message}</MessageScreen>;
}
