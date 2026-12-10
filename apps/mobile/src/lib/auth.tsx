import { ClerkProvider, useAuth, useClerk, useUser } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { ConvexAuthProvider, useAuthActions } from '@convex-dev/auth/react';
import { api } from '@kadao/backend/api';
import { ConvexProviderWithClerk } from 'convex/react-clerk';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { LaunchScreen } from '@/components/ui';

import { convex } from './convex';

/**
 * Two kinds of accounts (R-16): the website's email and Google accounts (Clerk), and Kadao usernames for
 * drivers and staff that an admin creates (Convex Auth). Usernames never wait for Clerk, so drivers can
 * work when it cannot be reached. Without a Clerk key (a local backend) only the older sign-in is offered.
 */
export const clerkKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

type Session = {
  /** The first name typed when the website account was made. */
  clerkName?: string;
  via: 'clerk' | 'kadao';
  signOut: () => Promise<void>;
  /** Connect again after the backend refused or missed the session (for example without signal). */
  retry: () => void;
};
const SessionContext = createContext<Session | null>(null);

/** How this phone is signed in, and signing out of it. */
export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs BackendProvider');
  return session;
}

export const useClerkName = () => useSession().clerkName;

/** Session tokens in the device keychain on native; the default (localStorage) on web. */
const storage =
  Platform.OS === 'web'
    ? undefined
    : {
        getItem: SecureStore.getItemAsync,
        setItem: SecureStore.setItemAsync,
        removeItem: SecureStore.deleteItemAsync,
      };

/** Whether the last sign-in on this phone was a website account: only then does the start wait for Clerk. */
const LAST = 'kadao.signedInWithClerk';
const lastWasClerk = async () => Platform.OS === 'web' || (await SecureStore.getItemAsync(LAST).catch(() => null)) === 'yes';
const remember = async (clerk: boolean) => {
  if (Platform.OS === 'web') return;
  await (clerk ? SecureStore.setItemAsync(LAST, 'yes') : SecureStore.deleteItemAsync(LAST)).catch(() => undefined);
};

function KadaoSession({ children }: { children: ReactNode }) {
  const { signOut } = useAuthActions();
  const value = useMemo<Session>(() => ({ via: 'kadao', signOut: async () => { await signOut(); }, retry: () => {} }), [signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function KadaoBackend({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthProvider
      client={convex}
      storage={storage}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}>
      <KadaoSession>{children}</KadaoSession>
    </ConvexAuthProvider>
  );
}

function ClerkBackend({ children }: { children: ReactNode }) {
  const clerk = useClerk();
  const { user } = useUser();
  const typed = user?.unsafeMetadata.kadaoDisplayName;
  const clerkName = typeof typed === 'string' ? typed : undefined;
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { void remember(true); }, []);
  const value = useMemo<Session>(() => ({
    via: 'clerk',
    clerkName,
    signOut: async () => {
      await remember(false);
      await clerk.signOut();
    },
    retry: () => setAttempt((n) => n + 1),
  }), [clerk, clerkName]);
  return (
    <ConvexProviderWithClerk key={attempt} client={convex} useAuth={useAuth}>
      <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
    </ConvexProviderWithClerk>
  );
}

function ChooseBackend({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const [waitForClerk, setWaitForClerk] = useState<boolean | null>(null);
  useEffect(() => { void lastWasClerk().then(setWaitForClerk); }, []);
  if (isLoaded && isSignedIn) return <ClerkBackend>{children}</ClerkBackend>;
  if (waitForClerk === null || (waitForClerk && !isLoaded)) return <LaunchScreen />;
  return <KadaoBackend>{children}</KadaoBackend>;
}

export function BackendProvider({ children }: { children: ReactNode }) {
  if (!clerkKey) return <KadaoBackend>{children}</KadaoBackend>;
  return (
    <ClerkProvider publishableKey={clerkKey} tokenCache={tokenCache}>
      <ChooseBackend>{children}</ChooseBackend>
    </ClerkProvider>
  );
}
