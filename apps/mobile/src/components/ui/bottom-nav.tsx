import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { AlertCircle, Banknote, Bell, Briefcase, CalendarCheck, CalendarDays, Compass, Home, Inbox, User, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Keyboard, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';
import { navSpace } from '@/lib/nav-space';

import { Box, HStack, Icon, Pressable } from './gluestack';
import { Text } from './text';

export type NavItems = Record<string, { label: string; Icon: LucideIcon; danger?: boolean }>;

const TOURIST_ITEMS: NavItems = {
  index: { label: 'Home', Icon: Home },
  explore: { label: 'Explore', Icon: Compass },
  trips: { label: 'Trips', Icon: Briefcase },
  bookings: { label: 'Bookings', Icon: CalendarCheck },
  earnings: { label: 'Earnings', Icon: Banknote },
  calendar: { label: 'Calendar', Icon: CalendarDays },
  updates: { label: 'Updates', Icon: Bell },
  sos: { label: 'SOS', Icon: AlertCircle, danger: true },
  inbox: { label: 'Inbox', Icon: Inbox },
  profile: { label: 'Account', Icon: User },
};

/** Equal-width destinations with a fixed selection indicator and unread badges. */
export function BottomNav({ state, navigateToTab, items = TOURIST_ITEMS }: BottomTabBarProps & { items?: NavItems }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const showsInbox = state.routes.some((route) => route.name === 'inbox');
  const showsUpdates = state.routes.some((route) => route.name === 'updates');
  const unread = useQuery(api.notifications.unreadCount, showsInbox || showsUpdates ? {} : 'skip') ?? 0;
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
      paddingBottom: navSpace(insets.bottom),
      paddingLeft: Math.max(insets.left, compact ? 16 : 8),
      paddingRight: Math.max(insets.right, compact ? 16 : 8),
    }}>
      <HStack accessibilityRole="tablist"
        className={cn('items-stretch', compact && 'gap-1 border border-line bg-white p-1')}
        style={compact ? { borderRadius: 26 } : undefined}>
        {state.routes.map((route, index) => {
          const item = items[route.name];
          if (!item) return null;
          const label = showsInbox && route.name === 'profile' ? 'Profile' : item.label;
          const active = state.index === index;
          const count = route.name === 'inbox' || route.name === 'updates' ? unread : 0;
          const labelTone = active ? (compact ? 'text-white' : 'text-primary') : 'text-muted';
          const iconTone = compact && active ? 'text-white' : item.danger ? 'text-danger' : active ? 'text-primary' : 'text-muted';
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={count ? `${t(label)}, ${count}` : t(label)}
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (!active) navigateToTab(route.key);
              }}
              className={cn('min-w-0 flex-1 items-center data-[active=true]:opacity-70',
                compact ? 'min-h-11 flex-row justify-center gap-2 px-2 py-2' : 'min-h-14 justify-start gap-0.5 px-0.5 py-1')}
              style={compact ? styles.compactTab : styles.tab}>
              {compact && active ? <Box pointerEvents="none" style={styles.compactPill} /> : null}
              {/* The key makes a new view when a tab opens or closes. Android forgets the round corners of a view that gets
                  its color back, so the pill turned square on the second visit. */}
              <Box key={active ? 'open' : 'closed'} className={cn('items-center justify-center', compact ? 'h-6 w-6' : 'h-8 w-12')}
                style={compact ? undefined : [styles.iconPill, active && (item.danger ? styles.selectedDanger : styles.selectedIcon)]}>
                <Icon as={item.Icon} size="lg" className={iconTone} />
                {count > 0 ? <Box className="absolute right-2 top-0.5 h-2.5 w-2.5 rounded-full border border-white bg-primary" /> : null}
              </Box>
              {/* One line in every language and text size: a wrapped label makes the bar uneven. */}
              <Text weight={active ? 'bold' : 'semibold'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}
                className={cn('text-center', compact ? 'shrink text-sm' : 'text-[11px] leading-4', labelTone)}>
                {t(label)}
              </Text>
            </Pressable>
          );
        })}
      </HStack>
    </Box>
  );
}

const styles = StyleSheet.create({
  tab: { borderRadius: 16 },
  compactTab: { borderRadius: 22 },
  iconPill: { borderRadius: 16, overflow: 'hidden', backgroundColor: 'transparent' },
  selectedIcon: { backgroundColor: colors.primarySoft },
  selectedDanger: { backgroundColor: colors.dangerSoft },
  compactPill: { ...StyleSheet.absoluteFill, borderRadius: 22, backgroundColor: colors.primary },
});
