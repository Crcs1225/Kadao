import { api } from '@kadao/backend/api';
import { checkPassword } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useSignInWithEmailPassword, useSignUpWithEmailPassword, useStartPasswordRecovery } from '@convex-dev/auth/methods/email-password/react';
import { useSignInWithUsernamePassword } from '@convex-dev/auth/methods/username-password/react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { startActivityAsync } from 'expo-intent-launcher';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ArrowRight, Check, LockKeyhole, MailCheck, WifiOff } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Linking, Platform, TextInput } from 'react-native';
import { FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { BotCheck, useBotCheck } from '@/components/bot-check';
import { Button, Chip, Divider, Icon, MotionView, Text } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/format';
import { openWebPage } from '@/lib/web';

import { describeAuthError } from './auth-errors';
import { AuthLayout, FormError, Shake } from './auth-hero';
import { FloatingField } from './floating-field';
import { linkProfile, savePendingName } from './pending-name';
import { PasswordInput, PasswordStrength } from './password-field';

type Mode = 'signIn' | 'signUp' | 'forgot';
type Sent = { email: string; purpose: 'signUp' | 'forgot' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESET_RESEND_MS = 60_000;
const SITE = 'https://kadao.app';
const HEADINGS = {
  signIn: { title: 'Welcome back', subtitle: 'Sign in to pick up where you left off.' },
  signUp: { title: 'Create your account', subtitle: 'One account for rides, stays, food and guides.' },
  forgot: { title: 'Reset password', subtitle: 'Enter your email to get a reset link.' },
};
const ACTIONS = { signIn: 'Sign in', signUp: 'Create account', forgot: 'Send reset link' };

function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  return name.slice(0, 1) + '***@' + domain;
}

export function SignInScreen({ initialMode }: { initialMode?: Mode }) {
  const { signIn: signInUsername } = useSignInWithUsernamePassword(api.auth);
  const { signIn: signInEmail } = useSignInWithEmailPassword(api.auth);
  const { signUp } = useSignUpWithEmailPassword(api.auth);
  const { startPasswordRecovery } = useStartPasswordRecovery(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { isAuthenticated } = useConvexAuth();
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode = initialMode ?? (params.mode === 'signUp' ? 'signUp' : 'signIn');
  const bot = useBotCheck(mode === 'signIn' ? 'sign_in' : mode === 'signUp' ? 'sign_up' : 'recovery');
  const emailAvailable = useQuery(api.me.signInOptions, {})?.email ?? true;
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [status, setStatus] = useState<'idle' | 'pending' | 'done'>('idle');
  const [seconds, setSeconds] = useState(0);
  const resendAt = useRef(0);
  const actionPending = useRef(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const reduceMotion = useReducedMotion();
  const busy = status !== 'idle';
  const trimmed = login.trim();
  const isEmail = trimmed.includes('@');
  const emailValid = EMAIL.test(trimmed);
  const newPassword = checkPassword(password, { email: login, name: firstName });

  useEffect(() => {
    if (sent?.purpose !== 'forgot') return;
    const timer = setInterval(() => setSeconds(Math.max(0, Math.ceil((resendAt.current - Date.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [sent?.purpose]);

  function backToSignIn() {
    router.dismissTo('/sign-in');
  }

  async function openInbox() {
    try {
      if (Platform.OS === 'android') await startActivityAsync('android.intent.action.MAIN', { category: 'android.intent.category.APP_EMAIL' });
      else await Linking.openURL('message://');
    } catch {
      setError('Open your email app to find the message from Kadao.');
    }
  }

  function startCooldown(ms: number) {
    resendAt.current = Date.now() + ms;
    setSeconds(Math.ceil(ms / 1000));
  }

  async function sendReset(email: string) {
    const result = await startPasswordRecovery({ email });
    if (result.success || result.userError.error === 'EMAIL_NOT_FOUND') {
      startCooldown(RESET_RESEND_MS);
      Keyboard.dismiss();
      setSent({ email, purpose: 'forgot' });
      return;
    }
    if (result.userError.error === 'RATE_LIMITED') startCooldown(result.userError.retryAfterMs);
    setError(describeAuthError(result.userError));
  }

  async function finishSignIn() {
    Keyboard.dismiss();
    await linkProfile(ensureProfile);
    setStatus('done');
    if (!reduceMotion) await new Promise((resolve) => setTimeout(resolve, 400));
    router.replace('/');
  }

  async function submit(demo?: { username: string; password: string }) {
    if (actionPending.current || status === 'done') return;
    setError(null);
    if (!demo && !isAuthenticated) {
      if (mode !== 'signIn' || isEmail) {
        if (!emailValid) return setError('Enter a valid email address.');
      } else if (!trimmed) return setError('Enter your email or username.');
      if (mode === 'signIn' && !password) return setError('Enter your password.');
      if (mode === 'signUp' && (!firstName.trim() || !newPassword.acceptable || !accepted)) {
        return setError('Enter your first name, meet the password requirements, and accept the terms.');
      }
      if (mode !== 'signIn' && !emailAvailable) return;
      if (sent?.purpose === 'forgot' && resendAt.current > Date.now()) return;
    }
    actionPending.current = true;
    setStatus('pending');
    try {
      if (isAuthenticated) return await finishSignIn();
      await bot.pass(demo?.username ?? (mode === 'forgot' && sent ? sent.email : trimmed));
      if (demo || mode === 'signIn') {
        const result = demo ? await signInUsername(demo)
          : isEmail ? await signInEmail({ email: trimmed, password })
          : await signInUsername({ username: trimmed, password });
        if (result.status === 'complete') return await finishSignIn();
        setError(describeAuthError(result.userError));
      } else if (mode === 'signUp') {
        const result = await signUp({ email: trimmed, password });
        if (result.success) {
          await savePendingName(firstName);
          Keyboard.dismiss();
          setSent({ email: trimmed, purpose: 'signUp' });
        } else setError(describeAuthError(result.userError));
      } else {
        await sendReset(sent?.email ?? trimmed);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      actionPending.current = false;
      setStatus((previous) => previous === 'done' ? previous : 'idle');
    }
  }

  function openLegal(path: '/terms' | '/privacy') {
    void Linking.openURL(SITE + path).catch((cause: unknown) => setError(errorMessage(cause)));
  }

  if (isAuthenticated && !busy && !error && !sent) return <Redirect href="/" />;

  const title = sent ? 'Check your inbox' : HEADINGS[mode].title;

  return (
    <AuthLayout signIn title={title} subtitle={sent ? undefined : HEADINGS[mode].subtitle}>
      {sent ? (
        <MotionView entering={FadeInDown.duration(220)} className="gap-4">
          <MotionView entering={ZoomIn.duration(250)} className="h-16 w-16 items-center justify-center rounded-full bg-success-soft">
            <Icon as={MailCheck} size="xl" className="text-success" />
          </MotionView>
          <Box className="gap-1">
            <Text weight="bold" className="text-base">{maskEmail(sent.email)}</Text>
            <Text className="text-base leading-6 text-muted">
              {sent.purpose === 'signUp'
                ? 'Open the verification link on this device to finish setting up your account.'
                : 'If there is an account for this email, a reset link will arrive. Open it on this device within 10 minutes.'}
            </Text>
          </Box>
          {sent.purpose === 'forgot' ? <BotCheck {...bot.widget} /> : null}
          <FormError message={error} />
          {sent.purpose === 'forgot' ? <>
            {Platform.OS === 'web' ? null : (
              <Button title="Open mail app" onPress={() => void openInbox()} />
            )}
            {seconds > 0 ? (
              <Box className="min-h-11 justify-center">
                <Text className="text-center text-sm text-muted">{'Resend available in ' + seconds + 's'}</Text>
              </Box>
            ) : <Button title="Resend link" variant="outline" loading={busy} onPress={() => void submit()} />}
            <Button title="Change email" variant="ghost" disabled={busy} onPress={() => { setSent(null); setError(null); }} />
          </> : null}
          <Button title="Back to sign in" variant={sent.purpose === 'signUp' ? 'primary' : 'ghost'} disabled={busy}
            onPress={backToSignIn} />
        </MotionView>
      ) : mode !== 'signIn' && !emailAvailable ? (
        <Box className="gap-4">
          <Text className="text-muted">{mode === 'signUp' ? 'Account creation by email is unavailable on this server.' : 'Email recovery is unavailable on this server. Contact Kadao support for help with your account.'}</Text>
          <Button title="Back to sign in" variant="outline" onPress={backToSignIn} />
        </Box>
      ) : (
        <Shake trigger={error}>
          <Box className="gap-4">
            {mode === 'forgot' ? (
              <MotionView entering={ZoomIn.duration(250)} className="h-14 w-14 items-center justify-center rounded-full bg-primary-soft">
                <Icon as={LockKeyhole} size="lg" className="text-primary" />
              </MotionView>
            ) : null}
            {mode === 'signUp' ? (
              <FloatingField placeholder="First name" autoCapitalize="words" autoComplete="given-name" maxLength={40}
                value={firstName} onChangeText={(value) => { setFirstName(value); setError(null); }} />
            ) : null}
            <FloatingField placeholder={mode === 'signIn' ? 'Email or username' : 'Email address'} autoCapitalize="none"
              autoCorrect={false} keyboardType={mode === 'signIn' ? 'default' : 'email-address'} autoComplete={mode === 'signIn' ? 'username' : 'email'}
              value={login} onChangeText={(value) => { setLogin(value); setError(null); }} valid={emailValid}
              returnKeyType={mode === 'forgot' ? 'go' : 'next'} onSubmitEditing={() => mode === 'forgot' ? void submit() : passwordRef.current?.focus()} />
            {mode !== 'forgot' ? (
              <PasswordInput inputRef={passwordRef} placeholder={mode === 'signUp' ? 'Create a password' : 'Password'}
                autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
                value={password} onChangeText={(value) => { setPassword(value); setError(null); }} onSubmitEditing={() => void submit()} />
            ) : null}
            {mode === 'signIn' ? (
              <Pressable accessibilityRole="link" disabled={busy} onPress={() => router.push('/forgot-password')} className="min-h-11 self-end justify-center">
                <Text weight="semibold" className="text-sm text-primary">Forgot password?</Text>
              </Pressable>
            ) : null}
            {mode === 'signUp' ? <>
              {password ? <PasswordStrength check={newPassword} segmented /> : null}
              <Box className="flex-row items-start gap-2">
                <Pressable accessibilityRole="checkbox" accessibilityLabel="I agree to the Terms and Privacy Policy"
                  accessibilityState={{ checked: accepted }} onPress={() => { setAccepted(!accepted); setError(null); }}
                  className="h-11 w-11 items-center justify-center rounded-input">
                  <Box className={cn('h-6 w-6 items-center justify-center rounded-md border', accepted ? 'border-primary bg-primary' : 'border-faint')}>
                    {accepted ? <MotionView entering={ZoomIn.duration(160)}><Check size={16} color={colors.white} /></MotionView> : null}
                  </Box>
                </Pressable>
                <Text className="flex-1 pt-2 text-sm leading-6 text-muted">
                  I agree to the <Text accessibilityRole="link" weight="bold" className="text-primary" onPress={() => openLegal('/terms')}>Terms</Text>
                  {' and '}
                  <Text accessibilityRole="link" weight="bold" className="text-primary" onPress={() => openLegal('/privacy')}>Privacy Policy</Text>.
                </Text>
              </Box>
            </> : null}
            <BotCheck {...bot.widget} />
            <FormError message={error} />
            <Button title={status === 'done' ? 'Signed in' : isAuthenticated ? 'Continue' : ACTIONS[mode]}
              loading={status === 'pending'} disabled={status === 'done' || (mode === 'signUp' && (!firstName.trim() || !emailValid || !newPassword.acceptable || !accepted))}
              accessibilityState={{ busy: status === 'pending' }}
              className={status === 'done' ? 'bg-success opacity-100' : undefined}
              icon={status === 'done' ? <Check size={18} color={colors.white} /> : <ArrowRight size={17} color={colors.white} />}
              onPress={() => void submit()} />
            {mode === 'signIn' ? (
              <Box className="min-h-11 flex-row flex-wrap items-center justify-center gap-1">
                <Text className="text-sm text-muted">New to Kadao?</Text>
                <Pressable accessibilityRole="link" disabled={busy} onPress={() => router.push('/sign-up')} className="min-h-11 justify-center">
                  <Text weight="bold" className="text-sm text-primary">Create an account</Text>
                </Pressable>
              </Box>
            ) : null}
            {mode === 'signIn' ? (
              <Box className="min-h-11 flex-row flex-wrap items-center justify-center gap-1">
                <Text className="text-sm text-muted">Driver, boat operator or business?</Text>
                <Pressable accessibilityRole="link" disabled={busy} onPress={() => router.push('/request-access')} className="min-h-11 justify-center">
                  <Text weight="bold" className="text-sm text-primary">Request access</Text>
                </Pressable>
              </Box>
            ) : (
              <Button title="Back to sign in" variant="ghost" disabled={busy} onPress={backToSignIn} />
            )}
          </Box>
        </Shake>
      )}
      {__DEV__ && mode === 'signIn' && !sent ? (
        <Box className="mt-6 gap-3">
          <Divider label="Demo accounts" />
          <Box className="flex-row flex-wrap gap-2">
            {[
              { username: 'tourist', label: 'Tourist (Marc)' },
              { username: 'driver01', label: 'Driver 01' },
              { username: 'driver02', label: 'Driver 02' },
            ].map(({ username, label }) => (
              <Chip key={username} label={label} onPress={() => void submit({ username, password: 'Bolinao-Demo-2026' })} />
            ))}
          </Box>
        </Box>
      ) : null}
      {mode === 'signIn' && !sent ? (
        <Button title="Browse offline guide" variant="ghost" className="mt-5 self-center"
          icon={<WifiOff size={16} color={colors.primary} />} disabled={busy} onPress={() => router.push('/offline')} />
      ) : null}
    </AuthLayout>
  );
}
