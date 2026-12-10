import { api } from '@kadao/backend/api';
import { useAuthActions } from '@convex-dev/auth/react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';

import { Button, LaunchScreen, MessageScreen } from '@/components/ui';
import { linkProfile } from '@/features/auth/pending-name';
import { errorMessage } from '@/lib/format';

/** Entry gate: signed out → sign-in; signed in → the home of the active role. */
export default function Index() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.me.profile, isAuthenticated ? {} : 'skip');
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { signOut } = useAuthActions();
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && profile === null && !linkError) {
      linkProfile(ensureProfile).catch((e: unknown) => setLinkError(errorMessage(e)));
    }
  }, [isAuthenticated, profile, ensureProfile, linkError]);

  if (linkError) {
    return (
      <MessageScreen title="Can't open your account" actions={<>
        <Button title="Try again" onPress={() => setLinkError(null)} />
        <Button title="Sign out" variant="outline" onPress={() => void signOut().then(() => setLinkError(null))} />
      </>}>
        {linkError}
      </MessageScreen>
    );
  }

  if (isLoading || (isAuthenticated && !profile)) {
    return <LaunchScreen />;
  }
  if (!isAuthenticated) return <Redirect href="/sign-in" />;

  if (profile!.suspended) {
    return (
      <MessageScreen title="Account suspended" actions={<Button title="Sign out" variant="outline" onPress={() => void signOut()} />}>
        This account ({profile!.username}) cannot be used right now. Write to support@kadao.app.
      </MessageScreen>
    );
  }

  switch (profile!.activeRole) {
    case 'tourist':
      return <Redirect href="/tourist" />;
    case 'driver':
      return <Redirect href="/driver" />;
    case 'guide':
      return <Redirect href="/guide" />;
    default:
      return (
        <MessageScreen title="Use the website" actions={<Button title="Sign out" variant="outline" onPress={() => void signOut()} />}>
          This account ({profile!.username}) works on the Kadao website, not in the phone app.
        </MessageScreen>
      );
  }
}
