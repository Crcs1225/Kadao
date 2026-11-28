import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { api } from '@kadao/backend/api';
import { ConvexReactClient } from 'convex/react';
import * as SecureStore from 'expo-secure-store';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_CONVEX_URL;
if (!url) throw new Error('EXPO_PUBLIC_CONVEX_URL is not set. Copy apps/mobile/.env.example to .env.local.');

export const convex = new ConvexReactClient(url, { unsavedChangesWarning: false });

/** Session tokens in the device keychain on native; the default (localStorage) on web. */
const storage =
  Platform.OS === 'web'
    ? undefined
    : {
        getItem: SecureStore.getItemAsync,
        setItem: SecureStore.setItemAsync,
        removeItem: SecureStore.deleteItemAsync,
      };

export function BackendProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthProvider
      client={convex}
      storage={storage}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}>
      {children}
    </ConvexAuthProvider>
  );
}
