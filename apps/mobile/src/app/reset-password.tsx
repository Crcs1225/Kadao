import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useCompletePasswordRecovery } from '@convex-dev/auth/methods/email-password/react';
import { useMutation } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Card, Input, Screen, Text } from '@/components/ui';
import { describeAuthError } from '@/lib/auth-errors';
import { errorMessage } from '@/lib/format';

/** Opened from the reset email (bolinao://reset-password?code=…): choose a new password, then signed in. */
export default function ResetPassword() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  if (!code) return <Failed message="This link is incomplete. Open the latest email from Bolinao Travel again." />;
  return <ChoosePassword emailCode={code} />;
}

function ChoosePassword({ emailCode }: { emailCode: string }) {
  const state = useCompletePasswordRecovery(api.auth, { emailCode });
  const ensureProfile = useMutation(api.me.ensureProfile);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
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
    if (password !== confirm) return setError('The two passwords do not match.');
    setError(null);
    const result = await ready.completePasswordRecovery({ newPassword: password });
    if (result.status !== 'complete') return setError(describeAuthError(result.userError));
    try {
      await ensureProfile({});
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen className="px-6">
      <Text weight="extrabold" className="mt-16 text-3xl tracking-tight">
        Choose a new password
      </Text>
      <Card className="mt-8 gap-3">
        <Input icon={<KeyRound size={18} color={colors.faint} />} placeholder="New password" secureTextEntry autoComplete="new-password" value={password} onChangeText={setPassword} />
        <Input
          icon={<KeyRound size={18} color={colors.faint} />}
          placeholder="Repeat new password"
          secureTextEntry
          autoComplete="new-password"
          value={confirm}
          onChangeText={setConfirm}
          onSubmitEditing={() => void submit()}
        />
        {error ? <Text className="text-sm text-danger">{error}</Text> : null}
        <Button title="Save and sign in" loading={ready.pending} disabled={!password || !confirm} onPress={() => void submit()} />
      </Card>
    </Screen>
  );
}

function Failed({ message }: { message: string }) {
  return (
    <Screen className="px-6">
      <Text weight="extrabold" className="mt-24 text-2xl">
        {"Couldn't reset your password"}
      </Text>
      <Text className="mt-2 text-muted">{message}</Text>
      <Button title="Back to sign in" variant="outline" className="mt-8" onPress={() => router.replace('/sign-in')} />
    </Screen>
  );
}
