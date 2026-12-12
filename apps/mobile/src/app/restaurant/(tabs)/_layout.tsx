import { Tabs } from 'expo-router/js-tabs';
import { CalendarDays, ClipboardList, Home, UserRoundCog, Utensils } from 'lucide-react-native';

import { BottomNav, type NavItems } from '@/components/ui';

const items: NavItems = {
  index: { label: 'Today', Icon: Home },
  orders: { label: 'Orders', Icon: ClipboardList },
  events: { label: 'Events', Icon: CalendarDays },
  menu: { label: 'Menu', Icon: Utensils },
  account: { label: 'Account', Icon: UserRoundCog },
};

export default function RestaurantTabs() {
  return (
    <Tabs tabBar={(props) => <BottomNav {...props} items={items} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="orders" />
      <Tabs.Screen name="events" />
      <Tabs.Screen name="menu" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
