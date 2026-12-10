import { useUser } from '@clerk/expo';
import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useConvexAuth, useMutation } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Header, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useProfile } from '@/lib/session';

import { PasswordInput, PasswordStrength, useNewPassword } from './password-field';
import { describeAuthError } from './auth-errors';
import { clerkErrorText } from './clerk-errors';

type Change = (current: string, next: string) => Promise<string | null>;

/** Kadao usernames (drivers and staff) and older email accounts. */
export function ChangePasswordScreen() {
  const changePassword = useMutation(api.auth.changePassword);
  return <PasswordForm change={async (currentPassword, password) => {
    const result = await changePassword({ currentPassword, newPassword: password, signOutOtherSessions: true }).catch((e: unknown) => errorMessage(e));
    if (typeof result === 'string') return result;
    if (result.success) return null;
    return result.userError.error === 'INVALID_CREDENTIALS' ? 'The current password is wrong.' : describeAuthError(result.userError);
  }} />;
}

/** Website accounts. One made with Google has no password yet and can add one. */
export function ClerkChangePasswordScreen() {
  const { user } = useUser();
  const hasPassword = user?.passwordEnabled ?? true;
  return <PasswordForm needsCurrent={hasPassword} change={async (current, newPassword) => {
    try {
      await user!.updatePassword({ ...(hasPassword ? { currentPassword: current } : {}), newPassword, signOutOfOtherSessions: true });
      return null;
    } catch (e) {
      const first = (e as { errors?: { code?: string; meta?: { paramName?: string } }[] }).errors?.[0];
      const code = first?.code;
      // Clerk names the field, not the problem, when the current password is wrong.
      if (code === 'form_password_incorrect' || (code === 'form_password_validation_failed' && first?.meta?.paramName === 'current_password')) return 'The current password is wrong.';
      if (code === 'session_reverification_required') return 'For your safety, sign out, sign in again, then change the password.';
      return clerkErrorText(e);
    }
  }} />;
}

/** Other devices are signed out after the change. `change` returns what went wrong, or null. */
function PasswordForm({ change, needsCurrent = true }: { change: Change; needsCurrent?: boolean }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [current, setCurrent] = useState('');
  const profile = useProfile();
  const pw = useNewPassword({ username: profile?.username, name: profile?.name });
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
    const problem = await change(current, pw.password);
    setPending(false);
    if (problem) setError(problem);
    else setDone(true);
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
            {needsCurrent ? <PasswordInput placeholder="Current password" autoComplete="current-password" value={current} onChangeText={setCurrent} /> : <Text className="text-sm text-muted">You sign in with Google. Add a password to also sign in with your email.</Text>}
            <PasswordInput placeholder="New password" autoComplete="new-password" value={pw.password} onChangeText={pw.setPassword} />
            <PasswordInput placeholder="Repeat new password" autoComplete="new-password" value={pw.confirm} onChangeText={pw.setConfirm} onSubmitEditing={() => void submit()} />
            {pw.password.length > 0 ? <PasswordStrength check={pw.check} confirm={{ value: pw.confirm, matches: pw.matches }} /> : null}
            {error ? <Text className="text-sm text-danger">{error}</Text> : null}
            <Button title="Change password" loading={pending} disabled={(needsCurrent && !current) || !pw.ready} onPress={() => void submit()} />
          </Card>
        )}
      </View>
    </Screen>
  );
}
