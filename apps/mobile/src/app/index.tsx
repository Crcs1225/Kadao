import { api } from '@kadao/backend/api';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { Redirect, type Href } from 'expo-router';
import { useEffect, useState } from 'react';

import { Button, MessageScreen } from '@/components/ui';
import { StartScreen } from '@/features/offline/start-screen';
import { linkProfile } from '@/features/auth/pending-name';
import { WorkScreen } from '@/features/updates/work-screen';
import { useClerkName, useSession } from '@/lib/auth';
import { errorMessage } from '@/lib/format';

/** Entry gate: signed out → welcome; signed in → the home of the active role. */
export default function Index() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.me.profile, isAuthenticated ? {} : 'skip');
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { via, signOut, retry } = useSession();
  const clerkName = useClerkName();
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && profile === null && !linkError) {
      linkProfile(ensureProfile, clerkName).catch((e: unknown) => setLinkError(errorMessage(e)));
    }
  }, [isAuthenticated, profile, ensureProfile, linkError, clerkName]);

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
    return <StartScreen />;
  }
  if (!isAuthenticated && via === 'clerk') {
    // Signed in to the website account, but the backend did not accept it yet (often no signal).
    return (
      <StartScreen><MessageScreen title="Can't open your account" actions={<>
        <Button title="Try again" onPress={retry} />
        <Button title="Sign out" variant="outline" onPress={() => void signOut()} />
      </>}>
        Check your connection and try again. If it keeps happening, write to support@kadao.app.
      </MessageScreen></StartScreen>
    );
  }
  if (!isAuthenticated) return <Redirect href="/welcome" />;

  if (profile!.suspended) {
    return (
      <MessageScreen title="Account suspended" actions={<Button title="Sign out" variant="outline" onPress={() => void signOut()} />}>
        This account ({profile!.username}) cannot be used right now. Write to support@kadao.app.
      </MessageScreen>
    );
  }

  if (profile!.onboardingPending) return <Redirect href="/account-setup" />;

  // Role URLs open their tab index. Expo can generate an explicit /index type after changing a route group.
  switch (profile!.activeRole) {
    case 'tourist':
      return <Redirect href="/tourist" />;
    case 'driver':
      return <Redirect href={'/driver' as Href} />;
    case 'guide':
      return <Redirect href="/guide" />;
    case 'resort':
      return <Redirect href={'/resort' as Href} />;
    case 'restaurant':
      return <Redirect href={'/restaurant' as Href} />;
    case 'admin':
    case 'super_admin':
      return <Redirect href="/admin" />;
    default:
      return <WorkScreen />;
  }
}
