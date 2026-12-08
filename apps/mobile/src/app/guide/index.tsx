import { colors } from '@kadao/ui';
import { useAuthActions } from '@convex-dev/auth/react';
import { router } from 'expo-router';
import { KeyRound, LogOut } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Card, Header, Screen, Text } from '@/components/ui';
import { forgetThisPhone } from '@/lib/push';

/** Guides are on the web for now (/guide on the Kadao web app); mobile guide screens come later (P2-01, P2-02). */
export default function GuideHome() {
  const { signOut } = useAuthActions();
  return (
    <Screen header={<Header title="Guide" />}>
      <View className="gap-3 px-6">
        <Card>
          <Text weight="bold">Use the Kadao website for now</Text>
          <Text className="mt-1 text-sm text-muted">Your guide dashboard (certificate, availability, rates and requests) is on the Kadao website. Sign in there with this account.</Text>
        </Card>
        <Pressable onPress={() => router.push('/change-password')} className="min-h-14 flex-row items-center gap-4 rounded-card border border-line bg-white px-5 active:opacity-80">
          <KeyRound size={20} color={colors.muted} />
          <Text weight="semibold">Change password</Text>
        </Pressable>
        <Pressable onPress={() => void forgetThisPhone().then(() => signOut()).then(() => router.replace('/sign-in'))} className="min-h-14 flex-row items-center gap-4 rounded-card bg-danger-soft px-5 active:opacity-80">
          <LogOut size={20} color={colors.danger} />
          <Text weight="bold" className="text-danger">
            Sign out
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}
