import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { AlertCircle, Banknote, Bell, CalendarCheck, CalendarDays, Compass, Home, User, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';

import { Text } from './text';

/** Every tab of the three menus, by route name. */
const ITEMS: Record<string, { label: string; Icon: LucideIcon; danger?: boolean }> = {
  index: { label: 'Home', Icon: Home },
  explore: { label: 'Explore', Icon: Compass },
  bookings: { label: 'Bookings', Icon: CalendarCheck },
  earnings: { label: 'Earnings', Icon: Banknote },
  calendar: { label: 'Calendar', Icon: CalendarDays },
  updates: { label: 'Updates', Icon: Bell },
  sos: { label: 'SOS', Icon: AlertCircle, danger: true },
  profile: { label: 'Account', Icon: User },
};

/**
 * The bottom menu (2026-12-10): five places per role, SOS always fourth (red) and Account last.
 * Tourist: Home · Explore · Bookings. Driver: Home · Earnings · Updates. Guide: Home · Calendar · Updates.
 */
export function BottomNav({ state, navigateToTab }: BottomTabBarProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const unread = useQuery(api.notifications.unreadCount, state.routes.some((r) => r.name === 'updates') ? {} : 'skip') ?? 0;
  return (
    <View accessibilityRole="tablist" className="flex-row border-t border-line bg-white px-2 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 10) }}>
      {state.routes.map((route, index) => {
        const item = ITEMS[route.name];
        if (!item) return null;
        const active = state.index === index;
        const color = item.danger ? colors.danger : active ? colors.primary : colors.muted;
        const count = route.name === 'updates' ? unread : 0;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={count ? `${t(item.label)}, ${count}` : t(item.label)}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) navigateToTab(route.key);
            }}
            className="min-h-14 flex-1 items-center justify-center gap-1 active:opacity-70">
            <View className={cn('h-8 w-14 items-center justify-center rounded-full', active && (item.danger ? 'bg-danger-soft' : 'bg-primary-soft'))}>
              <item.Icon size={22} color={color} strokeWidth={active ? 2.5 : 2} />
              {count > 0 ? <View className="absolute right-2.5 top-0.5 h-2.5 w-2.5 rounded-full border border-white bg-primary" /> : null}
            </View>
            <Text weight={active ? 'bold' : 'medium'} numberOfLines={1} className="text-[11px]" style={{ color }}>
              {t(item.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
