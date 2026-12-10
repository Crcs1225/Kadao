import { useClerk, useSignIn, useSignUp, useSSO } from '@clerk/expo';
import { useSignInWithUsernamePassword } from '@convex-dev/auth/methods/username-password/react';
import { api } from '@kadao/backend/api';
import { checkPassword } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { KeyRound, Mail, User } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { Button, Card, Input, Screen, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { openWebPage } from '@/lib/web';

import { describeAuthError } from './auth-errors';
import { clerkErrorText } from './clerk-errors';
import { PasswordInput, PasswordStrength } from './password-field';
import { linkProfile } from './pending-name';

type Step = 'signIn' | 'signUp' | 'forgot' | 'newPassword';
/** What the emailed (or authenticator) code is for. */
type CodeFor = 'signUp' | 'reset' | 'device' | 'totp';

const TITLES: Record<Step, string> = { signIn: 'Sign in', signUp: 'Create account', forgot: 'Forgot password', newPassword: 'New password' };

class Shown extends Error {}

/** Clerk methods return their error instead of throwing it. */
async function ok(result: Promise<{ error: unknown }>) {
  const { error } = await result;
  if (error) throw error;
}

/**
 * R-16: one sign-in for everyone. An email (or Google) is a Kadao website account; a name without "@"
 * is a username an admin made for a driver or staff. New tourists sign up with their email and a code.
 */
export function ClerkSignInScreen() {
  const t = useT();
  const clerk = useClerk();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { startSSOFlow } = useSSO();
  const { signIn: signInUsername } = useSignInWithUsernamePassword(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  const [step, setStep] = useState<Step>('signIn');
  const [codeFor, setCodeFor] = useState<CodeFor | null>(null);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  /** The last reset was for an email with no account, so no code was sent. */
  const [noAccount, setNoAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const trimmed = login.trim();
  const isEmail = trimmed.includes('@');
  const newPassword = checkPassword(password, { email: login, name });
  const choosing = step === 'signUp' || step === 'newPassword';

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Shown ? e.message : clerkErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  function go(next: Step) {
    setStep(next);
    setCodeFor(null);
    setPassword('');
    setCode('');
    setError(null);
    setNotice(null);
  }

  /** Back to the form: the unfinished attempt is dropped. */
  const startOver = () => run(async () => {
    await (codeFor === 'signUp' ? signUp.reset() : signIn.reset());
    go(codeFor === 'signUp' ? 'signUp' : 'signIn');
  });

  function askCode(purpose: CodeFor) {
    setCode('');
    setCodeFor(purpose);
  }

  // Finishing switches the whole app to the website account; the entry page then opens the right home.
  const navigate = () => router.replace('/');

  /** After the password or a code: signed in, or a code from email or an authenticator app is needed. */
  async function advance() {
    if (signIn.status === 'complete') return await ok(signIn.finalize({ navigate }));
    if (signIn.status === 'needs_new_password') return go('newPassword');
    if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') {
      const factors = signIn.supportedSecondFactors ?? [];
      if (factors.some((f) => f.strategy === 'totp')) return askCode('totp');
      if (factors.some((f) => f.strategy === 'email_code')) {
        await ok(signIn.mfa.sendEmailCode());
        return askCode('device');
      }
    }
    throw new Shown('Finish signing in on kadao.app, then try again here.');
  }

  async function sendReset() {
    await signIn.reset();
    const { error: missing } = await signIn.create({ identifier: trimmed });
    // The same answer whether or not the account exists, so the screen does not reveal who has one.
    setNoAccount(missing !== null);
    if (!missing) await ok(signIn.resetPasswordEmailCode.sendCode());
    else if (clerkErrorText(missing) !== clerkErrorText({ code: 'form_identifier_not_found' })) throw missing;
  }

  const submit = () => run(async () => {
    if (step === 'signIn' && !isEmail) {
      const result = await signInUsername({ username: trimmed, password });
      if (result.status !== 'complete') throw new Shown(describeAuthError(result.userError));
      await linkProfile(ensureProfile);
      return router.replace('/');
    }
    if (step === 'signIn') {
      await ok(signIn.password({ identifier: trimmed, password }));
      return await advance();
    }
    if (step === 'signUp') {
      await ok(signUp.password({ emailAddress: trimmed, password, legalAccepted: true, unsafeMetadata: { kadaoDisplayName: name.trim() } }));
      if (signUp.status === 'complete') return await ok(signUp.finalize({ navigate }));
      await ok(signUp.verifications.sendEmailCode());
      return askCode('signUp');
    }
    if (step === 'forgot') {
      await sendReset();
      return askCode('reset');
    }
    await ok(signIn.resetPasswordEmailCode.submitPassword({ password, signOutOfOtherSessions: true }));
    await advance();
  });

  const verify = () => run(async () => {
    const value = code.trim();
    if (codeFor === 'signUp') {
      await ok(signUp.verifications.verifyEmailCode({ code: value }));
      if (signUp.status !== 'complete') throw new Shown('Finish creating your account on kadao.app, then sign in here.');
      return await ok(signUp.finalize({ navigate }));
    }
    // The same answer as for a wrong code.
    if (codeFor === 'reset' && noAccount) throw new Shown(clerkErrorText({ code: 'form_code_incorrect' }));
    if (codeFor === 'reset') await ok(signIn.resetPasswordEmailCode.verifyCode({ code: value }));
    else if (codeFor === 'totp') await ok(signIn.mfa.verifyTOTP({ code: value }));
    else await ok(signIn.mfa.verifyEmailCode({ code: value }));
    await advance();
  });

  const resend = () => run(async () => {
    if (codeFor === 'signUp') await ok(signUp.verifications.sendEmailCode());
    else if (codeFor === 'reset') await sendReset();
    else await ok(signIn.mfa.sendEmailCode());
    setNotice('We sent a new code.');
  });

  const google = () => run(async () => {
    const { createdSessionId, setActive, signIn: pending, signUp: started } = await startSSOFlow({ strategy: 'oauth_google' });
    if (createdSessionId) {
      await (setActive ?? clerk.setActive)({ session: createdSessionId });
      return navigate();
    }
    // Closing the Google page is not an error.
    if (pending?.status === 'needs_second_factor' || started?.status === 'missing_requirements') throw new Shown('Finish signing in on kadao.app, then try again here.');
  });

  const canSubmit = step === 'forgot' ? isEmail
    : step === 'newPassword' ? newPassword.acceptable
      : step === 'signUp' ? isEmail && newPassword.acceptable && name.trim().length > 0
        : trimmed.length > 0 && password.length > 0;

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View className="px-6 pt-10">
          <View className="h-14 w-14 items-center justify-center rounded-2xl bg-primary">
            <Image source={require('@/../assets/images/kadao-mark.png')} style={{ width: 38, height: 38 }} contentFit="contain" accessibilityElementsHidden />
          </View>
          <Text className="mt-6 text-sm text-muted" weight="medium">{t('Welcome to Bolinao')}</Text>
          <Text weight="extrabold" accessibilityRole="header" className="text-3xl tracking-tight">{t(codeFor ? 'Enter your code' : TITLES[step])}</Text>

          {codeFor ? (
            <Card className="mt-8 gap-3">
              <Text className="text-sm text-muted">
                {codeFor === 'totp' ? t('Enter the code from your authenticator app.')
                  : codeFor === 'reset' ? t('If there is an account for {email}, we sent it a code.', { email: trimmed })
                    : t('We sent a code to {email}.', { email: trimmed })}
              </Text>
              <Input
                icon={<KeyRound size={18} color={colors.faint} />}
                placeholder={t('6-digit code')}
                accessibilityLabel={t('6-digit code')}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChangeText={setCode}
                onSubmitEditing={() => void verify()}
              />
              {error ? <Text accessibilityRole="alert" className="text-sm text-danger">{t(error)}</Text> : null}
              {notice ? <Text className="text-sm text-success">{t(notice)}</Text> : null}
              <Button title={t('Continue')} loading={busy} disabled={code.trim().length < 6} onPress={() => void verify()} />
              {codeFor !== 'totp' ? <Button title={t('Send a new code')} variant="ghost" disabled={busy} onPress={() => void resend()} /> : null}
              <Button title={t('Back')} variant="ghost" disabled={busy} onPress={() => void startOver()} />
            </Card>
          ) : (
            <Card className="mt-8 gap-3">
              {step === 'signUp' ? (
                <Input icon={<User size={18} color={colors.faint} />} placeholder={t('First name (shown to your driver)')} autoCapitalize="words" autoComplete="given-name" maxLength={40} value={name} onChangeText={setName} />
              ) : null}
              {step !== 'newPassword' ? (
                <Input
                  icon={<Mail size={18} color={colors.faint} />}
                  placeholder={t(step === 'signIn' ? 'Email or username' : 'Email')}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType={step === 'signIn' ? 'default' : 'email-address'}
                  autoComplete={step === 'signIn' ? 'username' : 'email'}
                  value={login}
                  onChangeText={setLogin}
                />
              ) : null}
              {step !== 'forgot' ? (
                <>
                  <PasswordInput
                    placeholder={t(choosing ? 'Create a password' : 'Password')}
                    autoComplete={choosing ? 'new-password' : 'current-password'}
                    value={password}
                    onChangeText={setPassword}
                    onSubmitEditing={() => { if (canSubmit) void submit(); }}
                  />
                  {choosing && password.length > 0 ? <PasswordStrength check={newPassword} /> : null}
                </>
              ) : <Text className="text-sm text-muted">{t('We will email you a code to choose a new password.')}</Text>}
              {error ? <Text accessibilityRole="alert" className="text-sm text-danger">{t(error)}</Text> : null}
              <Button title={t(step === 'forgot' ? 'Send code' : step === 'newPassword' ? 'Save password' : TITLES[step])} loading={busy} disabled={!canSubmit} onPress={() => void submit()} />
              {/* Apple requires its own sign-in next to Google on iPhones; that comes with the iPhone release. */}
              {(step === 'signIn' || step === 'signUp') && Platform.OS !== 'ios' ? (
                <Button title={t('Continue with Google')} variant="outline" disabled={busy} onPress={() => void google()} />
              ) : null}
              {step === 'signUp' ? (
                <View className="flex-row flex-wrap justify-center gap-x-1">
                  <Text className="text-xs text-muted">{t('By creating an account you agree to:')}</Text>
                  <Text weight="semibold" accessibilityRole="link" className="text-xs text-primary" onPress={() => void openWebPage('/terms')}>{t('Terms')}</Text>
                  <Text weight="semibold" accessibilityRole="link" className="text-xs text-primary" onPress={() => void openWebPage('/privacy')}>{t('Privacy policy')}</Text>
                </View>
              ) : null}
              {step === 'signIn' ? (
                <Pressable accessibilityRole="button" disabled={busy} onPress={() => go('forgot')} className="min-h-11 items-center justify-center">
                  <Text weight="semibold" className="text-sm text-muted">{t('Forgot password?')}</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => go(step === 'signIn' ? 'signUp' : 'signIn')} className="min-h-11 items-center justify-center">
                <Text weight="semibold" className="text-sm text-primary">{t(step === 'signIn' ? 'New here? Create account' : 'Have an account? Sign in')}</Text>
              </Pressable>
            </Card>
          )}
          <View nativeID="clerk-captcha" />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
