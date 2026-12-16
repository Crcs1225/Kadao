import { useClerk, useSignIn, useSignUp, useSSO } from '@clerk/expo';
import { useSignInWithUsernamePassword } from '@convex-dev/auth/methods/username-password/react';
import { api } from '@kadao/backend/api';
import { checkPassword } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation } from 'convex/react';
import { ConvexError } from 'convex/values';
import { router } from 'expo-router';
import { ArrowRight, Check, LockKeyhole, MailCheck, WifiOff } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, TextInput } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { BotCheck, useBotCheck } from '@/components/bot-check';
import { Appear, Button, CodeInput, Icon, Text, TextButton } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { openWebPage } from '@/lib/web';

import { describeAuthError } from './auth-errors';
import { GoogleMark } from './auth-header';
import { AuthLayout, FormError, Shake } from './auth-hero';
import { FloatingField } from './floating-field';
import { clerkErrorText } from './clerk-errors';
import { PasswordInput, PasswordStrength } from './password-field';
import { linkProfile } from './pending-name';

type Step = 'signIn' | 'signUp' | 'forgot' | 'newPassword';
/** What the emailed (or authenticator) code is for. */
type CodeFor = 'signUp' | 'reset' | 'device' | 'totp';

const SUBTITLES: Record<Step, string> = {
  signIn: 'Sign in to pick up where you left off.',
  signUp: 'Create an account to start exploring Bolinao.',
  forgot: 'We will email you a code to choose a new password.',
  newPassword: 'Choose a new password for your account.',
};

const TITLES: Record<Step, string> = { signIn: 'Sign in', signUp: 'Create account', forgot: 'Forgot password', newPassword: 'New password' };

class Shown extends Error {}

/** Seconds before another code can be asked for, so a slow email does not become five. */
const RESEND_AFTER = 30;
const EMAIL = /^[^@ ]+@[^@ ]+[.][^@ .]{2,}$/;

/** Clerk methods return their error instead of throwing it. */
async function ok(result: Promise<{ error: unknown }>) {
  const { error } = await result;
  if (error) throw error;
}

/**
 * R-16: one sign-in for everyone. An email (or Google) is a Kadao website account; a name without "@"
 * is a username an admin made for a driver or staff. New tourists sign up with their email and a code.
 */
export function ClerkSignInScreen({ initialStep = 'signIn' }: { initialStep?: Exclude<Step, 'newPassword'> }) {
  const t = useT();
  const clerk = useClerk();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { startSSOFlow } = useSSO();
  const { signIn: signInUsername } = useSignInWithUsernamePassword(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  /** For usernames only: Clerk checks email sign-ins itself. */
  const bot = useBotCheck('sign_in');
  const [step, setStep] = useState<Step>(initialStep);
  const [codeFor, setCodeFor] = useState<CodeFor | null>(null);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [accepted, setAccepted] = useState(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  /** The last reset was for an email with no account, so no code was sent. */
  const [noAccount, setNoAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const trimmed = login.trim();
  const isEmail = trimmed.includes('@');
  const emailOk = EMAIL.test(trimmed);
  const newPassword = checkPassword(password, { email: login, name });
  const choosing = step === 'signUp' || step === 'newPassword';
  const [failures, setFailures] = useState(0);
  const [emailLeft, setEmailLeft] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Shown ? e.message : e instanceof ConvexError ? errorMessage(e) : clerkErrorText(e));
      setFailures((n) => n + 1);
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  function go(next: Step) {
    setStep(next);
    setEmailLeft(false);
    setCodeFor(null);
    setPassword('');
    setCode('');
    setError(null);
    setNotice(null);
  }

  /** Back to the form: the unfinished attempt is dropped. */
  const startOver = () => run(async () => {
    await (codeFor === 'signUp' ? signUp.reset() : signIn.reset());
    go(codeFor === 'signUp' ? 'signUp' : codeFor === 'reset' ? 'forgot' : 'signIn');
  });

  function askCode(purpose: CodeFor) {
    setCode('');
    setWait(RESEND_AFTER);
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
    if (!canSubmit) return;
    if (step === 'signIn' && !isEmail) {
      await bot.pass(trimmed);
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
      await ok(signUp.password({ emailAddress: trimmed, password, legalAccepted: accepted, unsafeMetadata: { kadaoDisplayName: name.trim() } }));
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

  const verify = (value: string) => run(async () => {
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
    setCode('');
    setWait(RESEND_AFTER);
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

  const canSubmit = step === 'forgot' ? emailOk
    : step === 'newPassword' ? newPassword.acceptable
      : step === 'signUp' ? emailOk && newPassword.acceptable && name.trim().length > 0 && accepted
        : trimmed.length > 0 && password.length > 0;

  return (
    <AuthLayout signIn title={t(codeFor ? 'Enter your code' : TITLES[step])} subtitle={codeFor ? undefined : t(SUBTITLES[step])}>
      <Shake trigger={failures}>
        <Appear key={codeFor ?? step}>
          <Box className="gap-4">
            {codeFor ? (
              <>
                <Box className="h-14 w-14 items-center justify-center rounded-full bg-primary-soft">
                  <Icon as={MailCheck} size="lg" className="text-primary" />
                </Box>
                <Text className="text-sm text-muted">
                  {codeFor === 'totp' ? t('Enter the code from your authenticator app.')
                    : codeFor === 'reset' ? t('If there is an account for {email}, we sent it a code.', { email: trimmed })
                      : t('We sent a code to {email}.', { email: trimmed })}
                </Text>
                <CodeInput label={t('6-digit code')} value={code} onChange={setCode} onComplete={(value) => void verify(value)} disabled={busy} />
                <FormError message={error ? t(error) : null} />
                {notice ? <Text className="text-sm text-success">{t(notice)}</Text> : null}
                <Button title={t('Continue')} loading={busy} disabled={code.length < 6} onPress={() => void verify(code)} />
                {codeFor !== 'totp' ? (
                  <>
                    <TextButton title={wait > 0 ? t('Send a new code in {seconds}s', { seconds: wait }) : t('Send a new code')} tone={wait > 0 ? 'muted' : 'primary'} disabled={busy || wait > 0} onPress={() => void resend()} />
                    <Text className="text-center text-xs text-muted">{t('No email? Check your spam folder.')}</Text>
                  </>
                ) : null}
                <TextButton title={t('Back')} tone="muted" disabled={busy} onPress={() => void startOver()} />
              </>
            ) : (
              <>
                {step === 'signUp' ? (
                  <Text className="text-xs text-muted">{t('Sign-up is for travellers. Drivers, boat operators and businesses: request access instead.')}</Text>
                ) : null}
                {step === 'signUp' ? (
                  <FloatingField placeholder={t('First name (shown to your driver)')} autoCapitalize="words" autoComplete="given-name" maxLength={40} value={name} onChangeText={setName} />
                ) : null}
                {step === 'forgot' ? (
                  <>
                    <Box className="h-14 w-14 items-center justify-center rounded-full bg-primary-soft">
                      <Icon as={LockKeyhole} size="lg" className="text-primary" />
                    </Box>
                    <Text className="text-sm text-muted">{t('Drivers and staff with a username: write to support@kadao.app and Kadao gives you a new password.')}</Text>
                  </>
                ) : null}
                {step !== 'newPassword' ? (
                  <Box className="gap-1">
                    <FloatingField
                      placeholder={t(step === 'signIn' ? 'Email or username' : 'Email')}
                      accessibilityLabel={t(step === 'signIn' ? 'Email or username' : 'Email')}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType={step === 'signIn' ? 'default' : 'email-address'}
                      autoComplete={step === 'signIn' ? 'username' : 'email'}
                      value={login}
                      onChangeText={setLogin}
                      onFocus={() => setEmailLeft(false)}
                      onBlur={() => setEmailLeft(true)}
                      valid={emailOk}
                      returnKeyType={step === 'forgot' ? 'go' : 'next'}
                      onSubmitEditing={() => step === 'forgot' ? void submit() : passwordRef.current?.focus()}
                    />
                    {emailLeft && trimmed && !emailOk && (isEmail || step !== 'signIn') ? <Text className="px-2 text-xs text-danger">{t('Enter a valid email address.')}</Text> : null}
                  </Box>
                ) : null}
                {step !== 'forgot' ? (
                  <>
                    <PasswordInput
                      inputRef={passwordRef}
                      placeholder={t(choosing ? 'Create a password' : 'Password')}
                      accessibilityLabel={t(choosing ? 'Create a password' : 'Password')}
                      autoComplete={choosing ? 'new-password' : 'current-password'}
                      value={password}
                      onChangeText={setPassword}
                      onSubmitEditing={() => { if (canSubmit) void submit(); }}
                    />
                    {choosing ? <PasswordStrength check={newPassword} segmented /> : null}
                  </>
                ) : null}
                {step === 'signIn' ? <Box className="items-end"><TextButton title={t('Forgot password?')} disabled={busy} onPress={() => router.push('/forgot-password')} /></Box> : null}
                {step === 'signUp' ? (
                  <Box className="flex-row items-start gap-1">
                    <Pressable accessibilityRole="checkbox" accessibilityLabel={t('I agree to the Terms and Privacy Policy')}
                      accessibilityState={{ checked: accepted }} onPress={() => setAccepted(!accepted)}
                      className="h-11 w-11 items-start justify-center">
                      <Box className={accepted ? 'h-6 w-6 items-center justify-center rounded-md bg-primary' : 'h-6 w-6 rounded-md border border-faint bg-white'}>
                        {accepted ? <Check size={16} color={colors.white} /> : null}
                      </Box>
                    </Pressable>
                    {/* One sentence, so it wraps like text at any text size. */}
                    <Text className="flex-1 pt-2 text-sm leading-7 text-muted">
                      {t('I agree to the')}{' '}
                      <Text accessibilityRole="link" weight="bold" className="text-sm leading-7 text-primary" onPress={() => void openWebPage('/terms')}>{t('Terms')}</Text>
                      {` ${t('and')} `}
                      <Text accessibilityRole="link" weight="bold" className="text-sm leading-7 text-primary" onPress={() => void openWebPage('/privacy')}>{t('Privacy policy')}</Text>
                    </Text>
                  </Box>
                ) : null}
                {step === 'signIn' && trimmed && !isEmail ? <BotCheck {...bot.widget} /> : null}
                <FormError message={error ? t(error) : null} />
                <Button title={t(step === 'forgot' ? 'Send code' : step === 'newPassword' ? 'Save password' : TITLES[step])}
                  icon={<ArrowRight size={17} color={colors.white} />} loading={busy} disabled={!canSubmit} onPress={() => void submit()} />
                {/* Apple requires its own sign-in next to Google on iPhones; that comes with the iPhone release. */}
                {(step === 'signIn' || step === 'signUp') && Platform.OS !== 'ios' ? (
                  <>
                    <Box className="flex-row items-center gap-3"><Box className="h-px flex-1 bg-line" /><Text className="text-xs text-muted">{t('or')}</Text><Box className="h-px flex-1 bg-line" /></Box>
                    <Button title={t('Continue with Google')} variant="outline" icon={<GoogleMark />} disabled={busy} onPress={() => void google()} />
                  </>
                ) : null}
                {step === 'signIn' ? (
                  <>
                    <Box className="flex-row flex-wrap items-center justify-center gap-2">
                      <Text className="text-sm text-muted">{t('New to Kadao?')}</Text>
                      <TextButton title={t('Create an account')} disabled={busy} onPress={() => router.push('/sign-up')} />
                    </Box>
                    <Box className="flex-row flex-wrap items-center justify-center gap-2">
                      <Text className="text-sm text-muted">{t('Driver, boat operator or business?')}</Text>
                      <TextButton title={t('Request access')} disabled={busy} onPress={() => router.push('/request-access')} />
                    </Box>
                    <Button title={t('Browse offline guide')} variant="ghost" icon={<WifiOff size={16} color={colors.primary} />} disabled={busy} onPress={() => router.push('/offline')} />
                  </>
                ) : <TextButton title={t('Back to sign in')} tone="muted" disabled={busy} onPress={() => router.replace('/sign-in')} />}
              </>
            )}
          </Box>
        </Appear>
      </Shake>
      <Box nativeID="clerk-captcha" />
    </AuthLayout>
  );
}
