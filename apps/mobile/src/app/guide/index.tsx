import { colors } from '@kadao/ui';
import { useAuthActions } from '@convex-dev/auth/react';
import { router } from 'expo-router';
import { KeyRound, LogOut } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Card, Header, Screen, Text } from '@/components/ui';

/** Guides are Phase 2 (PILOT_FLAGS.guides = false). */
export default function GuideHome() {
  const { signOut } = useAuthActions();
  return (
    <Screen header={<Header title="Guide" />}>
      <View className="gap-3 px-6">
        <Card>
          <Text weight="bold">Guides are coming after the pilot</Text>
          <Text className="mt-1 text-sm text-muted">Profile, LGU certificate, availability and photographer-assistant bookings are planned for Phase 2.</Text>
        </Card>
        <Pressable onPress={() => router.push('/change-password')} className="min-h-14 flex-row items-center gap-4 rounded-card border border-line bg-white px-5 active:opacity-80">
          <KeyRound size={20} color={colors.muted} />
          <Text weight="semibold">Change password</Text>
        </Pressable>
        <Pressable onPress={() => void signOut().then(() => router.replace('/sign-in'))} className="min-h-14 flex-row items-center gap-4 rounded-card bg-danger-soft px-5 active:opacity-80">
          <LogOut size={20} color={colors.danger} />
          <Text weight="bold" className="text-danger">
            Sign out
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}
