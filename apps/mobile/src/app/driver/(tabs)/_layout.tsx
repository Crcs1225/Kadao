import { Tabs } from 'expo-router/js-tabs';
import { Car, UserRound } from 'lucide-react-native';

import { BottomNav, type NavItems } from '@/components/ui';

const items: NavItems = {
  index: { label: 'Duty', Icon: Car },
  account: { label: 'Account', Icon: UserRound },
};

export default function DriverTabs() {
  return (
    <Tabs
      detachInactiveScreens={false}
      tabBar={(props) => <BottomNav {...props} items={items} />}
      screenOptions={{ headerShown: false, freezeOnBlur: false }}>
      <Tabs.Screen name="index" options={{ lazy: false }} />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
