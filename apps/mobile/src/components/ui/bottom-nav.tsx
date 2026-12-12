import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { AlertCircle, Bell, Briefcase, Home, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';

import { Box, HStack, Icon, Pressable } from './gluestack';
import { Text } from './text';

export type NavItems = Record<string, { label: string; Icon: LucideIcon; danger?: boolean }>;

const TOURIST_ITEMS: NavItems = {
  index: { label: 'Home', Icon: Home },
  trips: { label: 'Trips', Icon: Briefcase },
  updates: { label: 'Updates', Icon: Bell },
  sos: { label: 'SOS', Icon: AlertCircle, danger: true },
};

/** Equal-width destinations with a fixed, rounded selection indicator. */
export function BottomNav({ state, navigateToTab, items = TOURIST_ITEMS }: BottomTabBarProps & { items?: NavItems }) {
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (keyboardVisible) return null;

  const compact = state.routes.filter((route) => items[route.name]).length === 2;
  return (
    <Box className={compact ? 'bg-cream pt-2' : 'border-t border-line bg-white pt-1.5'} style={{
      paddingBottom: Math.max(insets.bottom, Platform.OS === 'android' ? 26 : 8),
      paddingLeft: Math.max(insets.left, compact ? 16 : 8),
      paddingRight: Math.max(insets.right, compact ? 16 : 8),
    }}>
      <HStack accessibilityRole="tablist"
        className={cn('items-stretch', compact && 'gap-1 border border-line bg-white p-1')}
        style={compact ? { borderRadius: 26 } : undefined}>
        {state.routes.map((route, index) => {
          const item = items[route.name];
          if (!item) return null;
          const active = state.index === index;
          const labelTone = active ? (compact ? 'text-white' : 'text-ink') : 'text-muted';
          const iconTone = compact && active ? 'text-white' : item.danger ? 'text-danger' : active ? 'text-primary' : 'text-muted';
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (!active) navigateToTab(route.key);
              }}
              className={cn('min-w-0 flex-1 items-center data-[active=true]:opacity-70',
                compact ? 'min-h-11 flex-row justify-center gap-2 px-2 py-2' : 'min-h-14 justify-start gap-0.5 px-0.5 py-1',
                compact && active && 'bg-primary')}
              style={{ borderRadius: compact ? 22 : 16 }}>
              <View
                className={cn('items-center justify-center', compact ? 'h-6 w-6' : 'h-8 w-12',
                  !compact && active && (item.danger ? 'bg-danger-soft' : 'bg-primary-soft'))}
                style={{ borderRadius: 16 }}>
                <Icon as={item.Icon} size="lg" className={iconTone} />
              </View>
              <Text weight={active ? 'bold' : 'semibold'}
                className={cn('text-center', compact ? 'shrink text-sm' : 'text-[11px] leading-4', labelTone)}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </HStack>
    </Box>
  );
}
