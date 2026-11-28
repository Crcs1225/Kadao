import { Tabs } from 'expo-router/js-tabs';

import { BottomNav } from '@/components/ui';

export default function TouristTabs() {
  return (
    <Tabs tabBar={(props) => <BottomNav {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="trips" />
      <Tabs.Screen name="updates" />
      <Tabs.Screen name="sos" />
    </Tabs>
  );
}
