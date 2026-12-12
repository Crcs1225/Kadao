import { api } from '@kadao/backend/api';
import { useCompletePasswordRecovery } from '@convex-dev/auth/methods/email-password/react';
import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { Link as LinkIcon } from 'lucide-react-native';

import { Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/format';

import { AuthLayout, AuthNotice, FormError } from './auth-hero';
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
      <AuthLayout eyebrow="Password reset" title="Choose a new password">
        <AuthNotice loading title="Checking the link…" />
      </AuthLayout>
    );
  }
  if (state.status === 'error') return <Failed message={describeAuthError(state.userError)} />;
  if (state.status === 'complete') return null;
  const ready = state;

  async function submit() {
    if (!pw.ready) return;
    setError(null);
    const result = await ready.completePasswordRecovery({
      newPassword: pw.password,
    });
    if (result.status !== 'complete') return setError(describeAuthError(result.userError));
    try {
      await linkProfile(ensureProfile);
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <AuthLayout eyebrow="Password reset" title="Choose a new password">
      <Card className="gap-3">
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
        <Button title="Save and sign in" loading={ready.pending} disabled={!pw.ready} onPress={() => void submit()} />
      </Card>
    </AuthLayout>
  );
}

function Failed({ message }: { message: string }) {
  return (
    <AuthLayout eyebrow="Password reset" title="Link not working">
      <AuthNotice
        icon={LinkIcon}
        tone="danger"
        title="Couldn't reset your password"
        message={message}
        action={{
          title: 'Back to sign in',
          onPress: () => router.replace('/sign-in'),
        }}
      />
    </AuthLayout>
  );
}
