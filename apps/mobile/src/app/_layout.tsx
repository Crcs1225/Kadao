import '../global.css';

import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { GluestackUIProvider } from '@/components/ui/gluestack/provider';
// Defines the driver's background location task at load (expo-task-manager needs it in global scope).
import '@/features/dispatch/driver-tracking';
import { ErrorScreen, OfflineFrame } from '@/components/ui';
import { ConnectionDoctor } from '@/features/offline/connection-doctor';
import { KitKeeper } from '@/features/offline/kit';
import { OutboxSender } from '@/features/offline/outbox';
import { BackendProvider } from '@/lib/auth';
import { errorMessage } from '@/lib/format';
import { LanguageProvider } from '@/lib/i18n';
import { PushSetup } from '@/lib/push';
import { EmergencyNumbersKeeper } from '@/features/safety/emergency-numbers';

SplashScreen.preventAutoHideAsync();

/** Last resort: sign-in, chat or the layout itself failed. The role areas have their own. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // The splash screen may still cover the app if the failure came first.
  useEffect(() => { void SplashScreen.hideAsync(); }, []);
  return <ErrorScreen message={errorMessage(error)} onRetry={() => void retry()} />;
}

export default function RootLayout() {
  // For Expo Go and the web. App builds carry the font files (app.json, expo-font), so nothing can fail to load.
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <GluestackUIProvider>
      <LanguageProvider>
      <ConnectionDoctor />
      <BackendProvider>
        <PushSetup />
        <EmergencyNumbersKeeper />
        <KitKeeper />
        <OutboxSender />
        <StatusBar style="dark" />
        <OfflineFrame>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF4F4' } }} />
        </OfflineFrame>
      </BackendProvider>
      </LanguageProvider>
      </GluestackUIProvider>
    </SafeAreaProvider>
  );
}
