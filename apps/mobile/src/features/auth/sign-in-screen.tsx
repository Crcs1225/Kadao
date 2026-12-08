import { api } from '@kadao/backend/api';
import { checkPassword } from '@kadao/core';
import { colors, diagonal, gradients } from '@kadao/ui';
import {
  useSignInWithEmailPassword,
  useSignUpWithEmailPassword,
  useStartPasswordRecovery,
} from '@convex-dev/auth/methods/email-password/react';
import { useSignInWithUsernamePassword } from '@convex-dev/auth/methods/username-password/react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router } from 'expo-router';
import { Mail, MailCheck, MapPin, User } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { Button, Card, Chip, Input, Label, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { openWebPage } from '@/lib/web';

import { PasswordInput, PasswordStrength } from './password-field';
import { describeAuthError } from './auth-errors';
import { linkProfile, savePendingName } from './pending-name';

type Mode = 'signIn' | 'signUp' | 'forgot';

const TITLES: Record<Mode, string> = { signIn: 'Sign in', signUp: 'Create account', forgot: 'Forgot password' };

/**
 * Tourists sign up and sign in with email (Resend sends the email check and reset links).
 * Demo and staff accounts (driver01, dispatcher, …) sign in with their username.
 */
export function SignInScreen() {
  const { signIn: signInUsername, pending: p1 } = useSignInWithUsernamePassword(api.auth);
  const { signIn: signInEmail, pending: p2 } = useSignInWithEmailPassword(api.auth);
  const { signUp, pending: p3 } = useSignUpWithEmailPassword(api.auth);
  const { startPasswordRecovery, pending: p4 } = useStartPasswordRecovery(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { isAuthenticated } = useConvexAuth();
  const [mode, setMode] = useState<Mode>('signIn');
  // A hosted demo without a verified email sender offers username sign-in only.
  const emailAvailable = useQuery(api.me.signInOptions, {})?.email ?? true;
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<{ email: string; purpose: 'signUp' | 'forgot' } | null>(null);
  const busy = p1 || p2 || p3 || p4;
  const newPassword = checkPassword(password, { email: login, name: firstName });
  const trimmed = login.trim();
  const isEmail = trimmed.includes('@');

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setSentTo(null);
  }

  async function finishSignIn() {
    try {
      await linkProfile(ensureProfile);
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function submit(demo?: { username: string; password: string }) {
    if (busy) return;
    setError(null);
    if (demo) {
      const result = await signInUsername(demo);
      if (result.status === 'complete') return finishSignIn();
      return setError(
        result.userError.error === 'USER_NOT_FOUND'
          ? 'Demo accounts are not set up yet. Run: npx convex run seed:demoAccounts'
          : describeAuthError(result.userError),
      );
    }
    if (mode === 'signIn') {
      const result = isEmail
        ? await signInEmail({ email: trimmed, password })
        : await signInUsername({ username: trimmed, password });
      if (result.status === 'complete') return finishSignIn();
      return setError(describeAuthError(result.userError));
    }
    if (mode === 'signUp') {
      const result = await signUp({ email: trimmed, password });
      if (result.success) {
        // Shown to drivers and the dispatcher instead of anything from the email address.
        await savePendingName(firstName);
        return setSentTo({ email: trimmed, purpose: 'signUp' });
      }
      return setError(describeAuthError(result.userError));
    }
    const result = await startPasswordRecovery({ email: trimmed });
    if (result.success) return setSentTo({ email: result.sentTo, purpose: 'forgot' });
    // Same message whether or not the account exists, so the screen does not reveal who has one.
    if (result.userError.error === 'EMAIL_NOT_FOUND') return setSentTo({ email: trimmed, purpose: 'forgot' });
    return setError(describeAuthError(result.userError));
  }

  // Already signed in (e.g. opened /sign-in from a stale screen): the entry gate routes by role.
  // Not while a submit runs: that path navigates itself after linking the profile.
  if (isAuthenticated && !busy && !sentTo) return <Redirect href="/" />;

  const canSubmit = mode === 'forgot' ? isEmail : mode === 'signUp' ? isEmail && newPassword.acceptable && firstName.trim().length > 0 : trimmed.length > 0 && password.length > 0;

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View className="px-6 pt-10">
          <LinearGradient
            colors={[...gradients.ride]}
            start={diagonal.start}
            end={diagonal.end}
            style={{ width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
            <MapPin size={28} color={colors.white} />
          </LinearGradient>
          <Text className="mt-6 text-sm text-muted" weight="medium">
            Welcome to Bolinao
          </Text>
          <Text weight="extrabold" className="text-3xl tracking-tight">
            {TITLES[mode]}
          </Text>

          {sentTo ? (
            <Card className="mt-8 items-center gap-3">
              <MailCheck size={36} color={colors.primary} />
              <Text weight="bold" className="text-center text-lg">
                Check your email
              </Text>
              <Text className="text-center text-sm text-muted">
                {sentTo.purpose === 'signUp'
                  ? `We sent a link to ${sentTo.email}. Open it on this phone to finish creating your account.`
                  : `If there is an account for ${sentTo.email}, we sent it a link. Open it on this phone to choose a new password.`}
              </Text>
              <Text className="text-center text-xs text-faint">No email? Check your spam folder, or try again in a minute.</Text>
              <Button title="Back to sign in" variant="outline" className="self-stretch" onPress={() => switchMode('signIn')} />
            </Card>
          ) : (
            <Card className="mt-8 gap-3">
              {mode === 'signUp' ? (
                <Input
                  icon={<User size={18} color={colors.faint} />}
                  placeholder="First name (shown to your driver)"
                  autoCapitalize="words"
                  autoComplete="given-name"
                  maxLength={40}
                  value={firstName}
                  onChangeText={setFirstName}
                />
              ) : null}
              <Input
                icon={<Mail size={18} color={colors.faint} />}
                placeholder={mode === 'signIn' ? 'Email or username' : 'Email'}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType={mode === 'signIn' ? 'default' : 'email-address'}
                autoComplete={mode === 'signIn' ? 'username' : 'email'}
                value={login}
                onChangeText={setLogin}
              />
              {mode !== 'forgot' ? (
                <>
                  <PasswordInput
                    placeholder={mode === 'signUp' ? 'Create a password' : 'Password'}
                    autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
                    value={password}
                    onChangeText={setPassword}
                    onSubmitEditing={() => void submit()}
                  />
                  {mode === 'signUp' && password.length > 0 ? <PasswordStrength check={newPassword} /> : null}
                </>
              ) : (
                <Text className="text-sm text-muted">We will email you a link to choose a new password.</Text>
              )}
              {error ? <Text className="text-sm text-danger">{error}</Text> : null}
              <Button
                title={mode === 'forgot' ? 'Send reset link' : TITLES[mode]}
                loading={busy}
                disabled={!canSubmit}
                onPress={() => void submit()}
              />
              {mode === 'signUp' ? (
                <Text className="text-center text-xs text-muted">
                  By creating an account you agree to the{' '}
                  <Text weight="semibold" className="text-xs text-primary" onPress={() => void openWebPage('/terms')}>Terms</Text> and{' '}
                  <Text weight="semibold" className="text-xs text-primary" onPress={() => void openWebPage('/privacy')}>Privacy policy</Text>.
                </Text>
              ) : null}
              {mode === 'signIn' && emailAvailable ? (
                <Pressable onPress={() => switchMode('forgot')} className="items-center py-1">
                  <Text weight="semibold" className="text-sm text-muted">
                    Forgot password?
                  </Text>
                </Pressable>
              ) : null}
              {emailAvailable || mode !== 'signIn' ? (
                <Pressable onPress={() => switchMode(mode === 'signIn' ? 'signUp' : 'signIn')} className="items-center py-2">
                  <Text weight="semibold" className="text-sm text-primary">
                    {mode === 'signIn' ? 'New here? Create account' : 'Have an account? Sign in'}
                  </Text>
                </Pressable>
              ) : (
                <Text className="text-center text-xs text-muted">Demo: sign in with a demo username. Email sign-up opens once the Kadao domain is set up.</Text>
              )}
            </Card>
          )}

          {__DEV__ && !sentTo ? (
            <View className="mt-8">
              <Label>Demo accounts</Label>
              <View className="mt-3 flex-row flex-wrap gap-2">
                {[
                  { username: 'tourist', label: 'Tourist (Marc)' },
                  { username: 'driver01', label: 'Driver 01' },
                  { username: 'driver02', label: 'Driver 02' },
                ].map(({ username, label }) => (
                  <Chip key={username} label={label} onPress={() => void submit({ username, password: 'Bolinao-Demo-2026' })} />
                ))}
              </View>
              <Text className="mt-3 text-xs text-faint">Demo only. Phone number sign-in with SMS code comes before the pilot.</Text>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
