import { Tabs } from 'expo-router/js-tabs';
import { CalendarDays, Home, UserRound, UserRoundCog } from 'lucide-react-native';

import { BottomNav, type NavItems } from '@/components/ui';

const ITEMS: NavItems = {
  index: { label: 'Today', Icon: Home },
  calendar: { label: 'Calendar', Icon: CalendarDays },
  profile: { label: 'Profile', Icon: UserRound },
  account: { label: 'Account', Icon: UserRoundCog },
};

export default function GuideTabs() {
  return (
    <Tabs tabBar={(props) => <BottomNav {...props} items={ITEMS} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="calendar" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
