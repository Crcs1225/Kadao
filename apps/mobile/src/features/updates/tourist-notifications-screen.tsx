import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { BellRing, Car, CheckCheck, ShieldCheck, TicketPercent } from 'lucide-react-native';
import { useEffect, useState } from 'react';

import Animated, { FadeInDown, LinearTransition, useAnimatedStyle, useSharedValue, withSpring, ZoomOut } from 'react-native-reanimated';

import { EmptyState, Icon, LargeTitleScreen, ListSkeleton, MotionView, Text } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { openConversation } from '@/features/chat/chat-link';
import { cn } from '@/lib/cn';

type Filter = 'all' | 'booking' | 'promotion' | 'system';
const TABS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'booking', label: 'Bookings' },
  { id: 'promotion', label: 'Promos' },
  { id: 'system', label: 'System' },
];
const ICON = { booking: Car, promotion: TicketPercent, system: ShieldCheck } as const;
const TONE = { booking: 'bg-primary-soft', promotion: 'bg-pink', system: 'bg-success-soft' } as const;

function ago(ms: number, now: number) {
  const m = Math.round((now - ms) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

/** Segmented control whose white thumb springs to the selected tab. */
function Tabs({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const [w, setW] = useState(0);
  const index = TABS.findIndex((t) => t.id === value);
  const x = useSharedValue(index);
  useEffect(() => {
    x.value = withSpring(index, { damping: 20, stiffness: 240, mass: 0.7 });
  }, [index, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: (x.value * w) / TABS.length }] }));
  return (
    <Box className="rounded-full bg-line/70 p-1" onLayout={(e) => setW(e.nativeEvent.layout.width - 8)} accessibilityRole="tablist">
      {w > 0 ? (
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 4,
              bottom: 4,
              left: 4,
              width: w / TABS.length,
              borderRadius: 999,
              backgroundColor: colors.white,
              shadowColor: colors.ink,
              shadowOpacity: 0.08,
              shadowRadius: 6,
            },
            thumb,
          ]}
        />
      ) : null}
      <Box className="flex-row">
        {TABS.map((t) => (
          <Pressable
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: value === t.id }}
            onPress={() => onChange(t.id)}
            className="min-h-9 flex-1 items-center justify-center">
            <Text weight={value === t.id ? 'bold' : 'semibold'} className={cn('text-sm', value === t.id ? 'text-ink' : 'text-muted')}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </Box>
    </Box>
  );
}

/** Draft 18 — Notification Center: grouped New / Today / Earlier under a collapsing title. */
export function TouristNotificationsScreen() {
  const markAllRead = useMutation(api.notifications.markAllRead);
  const markRead = useMutation(api.notifications.markRead);
  const [filter, setFilter] = useState<Filter>('all');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const {
    results: rows,
    status,
    loadMore,
  } = usePaginatedQuery(api.notifications.page, { unreadOnly: false, ...(filter === 'all' ? {} : { type: filter }) }, { initialNumItems: 20 });
  const unread = useQuery(api.notifications.unreadCount, {}) ?? 0;
  const dayStart = new Date(now).setHours(0, 0, 0, 0);
  const groups = [
    { title: 'New', rows: rows.filter((n) => !n.read) },
    { title: 'Today', rows: rows.filter((n) => n.read && n._creationTime >= dayStart) },
    { title: 'Earlier', rows: rows.filter((n) => n.read && n._creationTime < dayStart) },
  ].filter((g) => g.rows.length);

  return (
    <LargeTitleScreen
      back
      title="Updates"
      subtitle={unread > 0 ? `${unread} new` : 'You are all caught up.'}
      onEndReached={status === 'CanLoadMore' ? () => loadMore(20) : undefined}
      right={
        unread > 0 ? (
          <Pressable
            onPress={() => void markAllRead({})}
            hitSlop={8}
            accessibilityRole="button"
            className="mb-1 flex-row items-center gap-1.5 rounded-full bg-primary-soft px-3 py-2 data-[active=true]:scale-95">
            <Icon as={CheckCheck} size="xs" className="text-primary" />
            <Text weight="bold" className="text-xs text-primary">
              Mark all read
            </Text>
          </Pressable>
        ) : null
      }
      sticky={<Tabs value={filter} onChange={setFilter} />}>
      <Box className="px-6">
        {status === 'LoadingFirstPage' ? <ListSkeleton /> : null}
        {status !== 'LoadingFirstPage' && rows.length === 0 ? (
          <EmptyState Icon={BellRing} title="You're all caught up" body="Booking updates and messages show up here." />
        ) : null}
        {groups.map((g) => (
          <Box key={g.title} className="mt-2 gap-2">
            <Text weight="bold" className="px-1 pt-2 text-xs uppercase tracking-wider text-muted">
              {g.title}
            </Text>
            {g.rows.map((n, i) => {
              const Glyph = ICON[n.type];
              return (
                <MotionView key={n._id} entering={FadeInDown.delay(Math.min(i, 6) * 50).duration(300)} layout={LinearTransition.springify().damping(18)}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (!n.read) void markRead({ notificationId: n._id });
                      if (n.chat) openConversation(n.chat);
                      else if (n.bookingId) router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: n.bookingId } });
                    }}
                    className={cn(
                      'flex-row gap-3 rounded-field border p-4 data-[active=true]:scale-[0.98]',
                      n.read ? 'border-line bg-white' : 'border-primary/20 bg-primary-soft/70 shadow-soft',
                    )}>
                    <Box className={cn('h-11 w-11 items-center justify-center rounded-full', n.read ? 'bg-cream' : TONE[n.type])}>
                      <Icon as={Glyph} size="lg" className={n.read ? 'text-muted' : 'text-primary'} />
                    </Box>
                    <Box className="flex-1">
                      <Box className="flex-row items-center gap-2">
                        <Text weight="bold" className="flex-1 text-sm">
                          {n.title}
                        </Text>
                        <Text className="text-xs text-faint">{ago(n._creationTime, now)}</Text>
                        {!n.read ? <MotionView exiting={ZoomOut.duration(200)} className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
                      </Box>
                      <Text className="mt-1 text-xs leading-5 text-muted">{n.body}</Text>
                    </Box>
                  </Pressable>
                </MotionView>
              );
            })}
          </Box>
        ))}
      </Box>
    </LargeTitleScreen>
  );
}
