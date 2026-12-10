import { colors } from '@kadao/ui';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { AlertCircle, Bell, Briefcase, Home, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';

import { Text } from './text';

const ITEMS: Record<string, { label: string; Icon: LucideIcon; danger?: boolean }> = {
  index: { label: 'Home', Icon: Home },
  trips: { label: 'Trips', Icon: Briefcase },
  updates: { label: 'Updates', Icon: Bell },
  sos: { label: 'SOS', Icon: AlertCircle, danger: true },
};

/** Design system "BottomNavigation": Home · Trips · Updates · SOS (red). */
export function BottomNav({ state, navigateToTab }: BottomTabBarProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <View
      className="flex-row items-center justify-between border-t border-line bg-white px-6 pt-4"
      style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      {state.routes.map((route, index) => {
        const item = ITEMS[route.name];
        if (!item) return null;
        const active = state.index === index;
        const color = item.danger ? (active ? colors.danger : '#F87171') : active ? colors.primary : colors.faint;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) navigateToTab(route.key);
            }}
            className="min-w-14 items-center gap-1">
            <item.Icon size={24} color={color} />
            <Text weight={active ? 'bold' : 'medium'} className="text-[10px] uppercase tracking-wider" style={{ color }}>
              {t(item.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
