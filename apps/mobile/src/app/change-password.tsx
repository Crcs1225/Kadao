import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useConvexAuth, useMutation } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { CheckCircle2, KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Header, Input, Screen, Text } from '@/components/ui';
import { describeAuthError } from '@/lib/auth-errors';
import { errorMessage } from '@/lib/format';

/** Change password for any signed-in account (username or email). Other devices are signed out. */
export default function ChangePassword() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const changePassword = useMutation(api.auth.changePassword);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;

  async function submit() {
    if (pending) return;
    if (next !== confirm) return setError('The two new passwords do not match.');
    if (next === current) return setError('Choose a password different from the current one.');
    setError(null);
    setPending(true);
    try {
      const result = await changePassword({ currentPassword: current, newPassword: next, signOutOtherSessions: true });
      if (result.success) setDone(true);
      else setError(result.userError.error === 'INVALID_CREDENTIALS' ? 'The current password is wrong.' : describeAuthError(result.userError));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen header={<Header title="Change password" />}>
      <View className="px-6">
        {done ? (
          <Card className="items-center gap-3">
            <CheckCircle2 size={36} color={colors.success} />
            <Text weight="bold" className="text-lg">
              Password changed
            </Text>
            <Text className="text-center text-sm text-muted">Other phones signed in to this account were signed out.</Text>
            <Button title="Done" className="self-stretch" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          </Card>
        ) : (
          <Card className="gap-3">
            <Input icon={<KeyRound size={18} color={colors.faint} />} placeholder="Current password" secureTextEntry autoComplete="current-password" value={current} onChangeText={setCurrent} />
            <Input icon={<KeyRound size={18} color={colors.faint} />} placeholder="New password" secureTextEntry autoComplete="new-password" value={next} onChangeText={setNext} />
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
            <Button title="Change password" loading={pending} disabled={!current || !next || !confirm} onPress={() => void submit()} />
          </Card>
        )}
      </View>
    </Screen>
  );
}
