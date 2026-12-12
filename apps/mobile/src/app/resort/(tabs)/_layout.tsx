import { Tabs } from 'expo-router/js-tabs';
import { BarChart3, CalendarDays, Home, UserRoundCog } from 'lucide-react-native';

import { BottomNav, type NavItems } from '@/components/ui';

const ITEMS: NavItems = {
  index: { label: 'Today', Icon: Home },
  calendar: { label: 'Calendar', Icon: CalendarDays },
  business: { label: 'Business', Icon: BarChart3 },
  account: { label: 'Account', Icon: UserRoundCog },
};

export default function ResortTabs() {
  return (
    <Tabs tabBar={(props) => <BottomNav {...props} items={ITEMS} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="calendar" />
      <Tabs.Screen name="business" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
