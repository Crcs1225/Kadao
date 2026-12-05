import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Car, ShieldCheck, TicketPercent } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Chip, EmptyState, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';

type Filter = 'all' | 'booking' | 'promotion' | 'system';
const ICON = { booking: Car, promotion: TicketPercent, system: ShieldCheck } as const;

function ago(ms: number) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

/** Draft 18 — Notification Center. */
export default function Updates() {
  const markAllRead = useMutation(api.notifications.markAllRead);
  const markRead = useMutation(api.notifications.markRead);
  const [filter, setFilter] = useState<Filter>('all');
  const { results: rows, status, loadMore } = usePaginatedQuery(api.notifications.page, { unreadOnly: false, ...(filter === 'all' ? {} : { type: filter }) }, { initialNumItems: 20 });
  const unread = useQuery(api.notifications.unreadCount, {}) ?? 0;
  const items = status === 'LoadingFirstPage' ? undefined : rows;

  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(20) : undefined}>
      <View className="flex-row items-center justify-between px-6 pt-6">
        <View className="flex-row items-center gap-2">
          <Text weight="extrabold" className="text-2xl tracking-tight">
            Notifications
          </Text>
          {unread > 0 ? (
            <View className="rounded-full bg-primary px-2 py-0.5">
              <Text weight="bold" className="text-xs text-white">
                {unread}
              </Text>
            </View>
          ) : null}
        </View>
        {unread > 0 ? (
          <Pressable onPress={() => void markAllRead({})} hitSlop={8}>
            <Text weight="semibold" className="text-sm text-primary">
              Mark all as read
            </Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-6 py-5">
        {(['all', 'booking', 'promotion', 'system'] as const).map((f) => (
          <Chip key={f} label={f === 'all' ? 'All' : f === 'booking' ? 'Bookings' : f === 'promotion' ? 'Promotions' : 'System'} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
      </ScrollView>
      {!items ? (
        <ActivityIndicator color={colors.primary} />
      ) : rows.length === 0 ? (
        <EmptyState title="You're all caught up" />
      ) : (
        <View className="gap-3 px-6">
          {rows.map((n) => {
            const Icon = ICON[n.type];
            return (
              <Pressable
                key={n._id}
                onPress={() => {
                  if (!n.read) void markRead({ notificationId: n._id });
                  if (n.bookingId) router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: n.bookingId } });
                }}
                className={cn('flex-row gap-4 rounded-card border p-4', n.read ? 'border-line bg-white' : 'border-primary/20 bg-primary-soft')}>
                <View className="h-11 w-11 items-center justify-center rounded-2xl bg-white">
                  <Icon size={20} color={colors.primary} />
                </View>
                <View className="flex-1">
                  <View className="flex-row justify-between">
                    <Text weight="bold" className="flex-1 text-sm">
                      {n.title}
                    </Text>
                    <Text className="text-xs text-faint">{ago(n._creationTime)}</Text>
                  </View>
                  <Text className="mt-1 text-xs leading-5 text-muted">{n.body}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
