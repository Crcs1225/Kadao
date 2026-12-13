import { Tabs } from 'expo-router/js-tabs';
import { Activity, ClipboardCheck, LayoutDashboard, User, Wallet } from 'lucide-react-native';

import { BottomNav, type NavItems } from '@/components/ui';

const ITEMS: NavItems = {
  index: { label: 'Overview', Icon: LayoutDashboard },
  reviews: { label: 'Reviews', Icon: ClipboardCheck },
  payments: { label: 'Payments', Icon: Wallet },
  operations: { label: 'Operations', Icon: Activity },
  account: { label: 'Account', Icon: User },
};

export default function AdminTabs() {
  return (
    <Tabs tabBar={(props) => <BottomNav {...props} items={ITEMS} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="reviews" />
      <Tabs.Screen name="payments" />
      <Tabs.Screen name="operations" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
