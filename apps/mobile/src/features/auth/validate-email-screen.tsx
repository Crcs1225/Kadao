import { api } from '@kadao/backend/api';
import { useCompleteSignUpWithEmailPassword } from '@convex-dev/auth/methods/email-password/react';
import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { MailX } from 'lucide-react-native';

import { errorMessage } from '@/lib/format';

import { AuthLayout, AuthNotice } from './auth-hero';
import { describeAuthError } from './auth-errors';
import { linkProfile } from './pending-name';

/** Opened from the sign-up email (kadao://validate-email?code=…): confirms the email and signs in. */
export function ValidateEmailScreen({ code }: { code?: string }) {
  if (!code) return <Failed message="This link is incomplete. Open the latest email from Kadao again." />;
  return <Complete emailCode={code} />;
}

function Complete({ emailCode }: { emailCode: string }) {
  const state = useCompleteSignUpWithEmailPassword(api.auth, { emailCode });
  const ensureProfile = useMutation(api.me.ensureProfile);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (state.status !== 'complete') return;
    linkProfile(ensureProfile)
      .then(() => router.replace('/'))
      .catch((e: unknown) => setLinkError(errorMessage(e)));
  }, [state.status, ensureProfile]);

  if (state.status === 'error') return <Failed message={describeAuthError(state.userError)} />;
  if (linkError) return <Failed message={linkError} />;
  return (
    <AuthLayout eyebrow="Almost there" title="Confirming your email">
      <AuthNotice loading title="Confirming your email…" message="This takes a few seconds." />
    </AuthLayout>
  );
}

function Failed({ message }: { message: string }) {
  return (
    <AuthLayout eyebrow="Almost there" title="Link not working">
      <AuthNotice
        icon={MailX}
        tone="danger"
        title="Couldn't confirm your email"
        message={message}
        action={{
          title: 'Back to sign in',
          onPress: () => router.replace('/sign-in'),
        }}
      />
    </AuthLayout>
  );
}
