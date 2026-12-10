import { Tabs } from 'expo-router/js-tabs';

import { BottomNav } from '@/components/ui';

export default function DriverTabs() {
  return (
    <Tabs tabBar={(props) => <BottomNav {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="earnings" />
      <Tabs.Screen name="updates" />
      <Tabs.Screen name="sos" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
