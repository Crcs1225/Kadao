import { api } from '@kadao/backend/api';
import { useAuthActions } from '@convex-dev/auth/react';
import { useConvexAuth, useMutation } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { CalendarCheck, Car, ShieldCheck } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Button, enterStep, Icon, MotionView, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useProfile } from '@/lib/session';

import { AuthLayout, AuthNotice, FormError } from './auth-hero';
import { FloatingField } from './floating-field';
import { InterestPicker } from './interest-picker';

function formatBirthday(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-');
}

export function AccountSetupScreen() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useProfile();
  const saveBirthday = useMutation(api.me.saveOnboardingBirthday);
  const complete = useMutation(api.me.completeOnboarding);
  const { signOut } = useAuthActions();
  const [birthday, setBirthday] = useState('');
  const [birthdayError, setBirthdayError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openUpdates, setOpenUpdates] = useState(false);
  const [editingBirthday, setEditingBirthday] = useState(false);
  const [editingInterests, setEditingInterests] = useState(false);
  const saving = useRef(false);

  if (isLoading || (isAuthenticated && profile === undefined)) {
    return <AuthLayout title="Finish setting up"><AuthNotice loading title="Opening your account" /></AuthLayout>;
  }
  if (!isAuthenticated) return <Redirect href="/sign-in" />;
  if (!profile || profile.suspended) return <Redirect href="/" />;
  if (!profile.onboardingPending) {
    return <Redirect href={openUpdates ? '/tourist/updates' : '/'} />;
  }

  async function finish(showUpdates: boolean) {
    if (saving.current) return;
    saving.current = true;
    setOpenUpdates(showUpdates);
    setBusy(true);
    setError(null);
    try {
      await complete({});
    } catch (cause) {
      setOpenUpdates(false);
      setError(errorMessage(cause));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function submit() {
    if (saving.current) return;
    setError(null);
    if (birthday.length !== 10) {
      setBirthdayError('Enter your full date of birth in YYYY-MM-DD format.');
      return;
    }
    saving.current = true;
    setBusy(true);
    Keyboard.dismiss();
    try {
      const problem = await saveBirthday({ birthday });
      if (problem) {
        setBirthdayError(problem === 'underage' ? 'You must be at least 13 to use Kadao.' : 'Enter a valid date of birth.');
      } else {
        setEditingBirthday(false);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (profile.onboardingBirthdaySaved && !editingBirthday && (profile.travelInterests == null || editingInterests)) {
    return (
      <InterestPicker onboarding initial={profile.travelInterests ?? []}
        onSaved={() => setEditingInterests(false)} onBack={() => setEditingBirthday(true)} />
    );
  }

  if (profile.onboardingBirthdaySaved && !editingBirthday) {
    return (
      <AuthLayout key="updates" signIn eyebrow="Step 3 of 3" title="Trip updates" subtitle="Find changes to your rides and bookings in the Updates tab.">
        <Box className="gap-4">
          <UpdatePreview icon={Car} title="Ride updates" description="See when a driver accepts your ride." step={0} />
          <UpdatePreview icon={CalendarCheck} title="Booking changes" description="Check confirmations and changes to your plans." step={1} />
          <FormError message={error} />
          <Button title="Open Updates" disabled={busy} loading={busy} onPress={() => void finish(true)} />
          <Button title="Skip for now" variant="ghost" disabled={busy} onPress={() => void finish(false)} />
          <Button title="Back" variant="ghost" disabled={busy} onPress={() => setEditingInterests(true)} />
        </Box>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout signIn eyebrow="Step 1 of 3" title="Finish setting up" subtitle="Enter your date of birth to confirm you’re old enough to use Kadao.">
      <Box className="gap-5">
        <FloatingField
          placeholder="Date of birth"
          accessibilityHint="Enter year, month, then day"
          value={birthday}
          onChangeText={(value) => {
            setBirthday(formatBirthday(value));
            setBirthdayError(null);
          }}
          keyboardType="number-pad"
          autoComplete="birthdate-full"
          editable={!busy}
          error={birthdayError}
          onSubmitEditing={() => void submit()}
        />
        <Text className="-mt-3 px-1 text-sm text-muted">YYYY-MM-DD</Text>
        <Box className="gap-2 rounded-card-lg border border-line bg-white p-4">
          <Box className="flex-row items-center gap-2">
            <Icon as={ShieldCheck} size="md" className="text-primary" />
            <Text weight="bold" className="text-base">Age requirements</Text>
          </Box>
          <Text className="text-sm leading-5 text-muted">You must be 13 or older to use Kadao.</Text>
          <Text className="text-sm leading-5 text-muted">You must be 18 or older to pay online or register a business.</Text>
        </Box>
        <FormError message={error} />
        <Button title="Continue" loading={busy} disabled={busy} onPress={() => void submit()} />
        <Button title="Sign out" variant="ghost" disabled={busy}
          onPress={() => void signOut().catch((cause: unknown) => setError(errorMessage(cause)))} />
        <Button title="Delete account" variant="ghost" disabled={busy} onPress={() => router.push('/close-incomplete-account')} />
      </Box>
    </AuthLayout>
  );
}

function UpdatePreview({ icon, title, description, step }: {
  icon: typeof Car;
  title: string;
  description: string;
  step: number;
}) {
  return (
    <MotionView entering={enterStep(step)} className="flex-row items-center gap-3 rounded-card-lg border border-line bg-white p-4">
      <Box className="h-11 w-11 items-center justify-center rounded-xl bg-primary-soft">
        <Icon as={icon} size="md" className="text-primary" />
      </Box>
      <Box className="flex-1 gap-1">
        <Text weight="bold" className="text-sm">{title}</Text>
        <Text className="text-sm leading-5 text-muted">{description}</Text>
      </Box>
    </MotionView>
  );
}
