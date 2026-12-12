import { api } from '@kadao/backend/api';
import { useConvexAuth, useMutation } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useProfile } from '@/lib/session';

import { AuthLayout, AuthNotice, FormError } from './auth-hero';
import { PasswordInput, PasswordStrength, useNewPassword } from './password-field';
import { describeAuthError } from './auth-errors';

/** Change password for any signed-in account (username or email). Other devices are signed out. */
export function ChangePasswordScreen() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const changePassword = useMutation(api.auth.changePassword);
  const [current, setCurrent] = useState('');
  const profile = useProfile();
  const pw = useNewPassword({
    username: profile?.username,
    name: profile?.name,
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;

  async function submit() {
    if (pending) return;
    if (!pw.ready) return;
    if (pw.password === current) return setError('Choose a password different from the current one.');
    setError(null);
    setPending(true);
    try {
      const result = await changePassword({
        currentPassword: current,
        newPassword: pw.password,
        signOutOtherSessions: true,
      });
      if (result.success) setDone(true);
      else setError(result.userError.error === 'INVALID_CREDENTIALS' ? 'The current password is wrong.' : describeAuthError(result.userError));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout back eyebrow="Account security" title="Change password">
      <View>
        {done ? (
          <AuthNotice
            icon={CheckCircle2}
            tone="success"
            title="Password changed"
            message="Other phones signed in to this account were signed out."
            action={{
              title: 'Done',
              onPress: () => (router.canGoBack() ? router.back() : router.replace('/')),
            }}
          />
        ) : (
          <Card className="gap-3">
            <PasswordInput placeholder="Current password" autoComplete="current-password" value={current} onChangeText={setCurrent} />
            <PasswordInput placeholder="New password" autoComplete="new-password" value={pw.password} onChangeText={pw.setPassword} />
            <PasswordInput
              placeholder="Repeat new password"
              autoComplete="new-password"
              value={pw.confirm}
              onChangeText={pw.setConfirm}
              onSubmitEditing={() => void submit()}
            />
            {pw.password.length > 0 ? <PasswordStrength check={pw.check} confirm={{ value: pw.confirm, matches: pw.matches }} /> : null}
            <FormError message={error} />
            <Button title="Change password" loading={pending} disabled={!current || !pw.ready} onPress={() => void submit()} />
          </Card>
        )}
      </View>
    </AuthLayout>
  );
}
