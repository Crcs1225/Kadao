import { View } from 'react-native';

import { Card, Header, Screen, Text } from '@/components/ui';

/** Guides are Phase 2 (PILOT_FLAGS.guides = false). */
export default function GuideHome() {
  return (
    <Screen header={<Header title="Guide" />}>
      <View className="px-6">
        <Card>
          <Text weight="bold">Guides are coming after the pilot</Text>
          <Text className="mt-1 text-sm text-muted">Profile, LGU certificate, availability and photographer-assistant bookings are planned for Phase 2.</Text>
        </Card>
      </View>
    </Screen>
  );
}
