import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { CalendarCheck, ShieldCheck, TicketPercent, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Card, Chip, EmptyState, Header, IconTile, Loading, Screen, TabHeader, Text, TextButton, type Tone } from '@/components/ui';
import { cn } from '@/lib/cn';
import { StayCheck } from '@/features/trust/stay-check';
import { useT } from '@/lib/i18n';

type Filter = 'all' | 'booking' | 'promotion' | 'system';
const KIND: Record<Exclude<Filter, 'all'>, { Icon: LucideIcon; tone: Tone; label: string }> = {
  booking: { Icon: CalendarCheck, tone: 'primary', label: 'Bookings' },
  promotion: { Icon: TicketPercent, tone: 'pink', label: 'Promotions' },
  system: { Icon: ShieldCheck, tone: 'success', label: 'From Kadao' },
};

function ago(ms: number) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

/** Every notice for the signed-in person. In the menu for drivers and guides; tourists open it from the bell; `work`: owners and staff. */
export function UpdatesScreen({ role, top }: { role: 'tourist' | 'driver' | 'guide' | 'work' | 'admin'; top?: ReactNode }) {
  const t = useT();
  const markAllRead = useMutation(api.notifications.markAllRead);
  const markRead = useMutation(api.notifications.markRead);
  const [filter, setFilter] = useState<Filter>('all');
  const { results: rows, status, loadMore } = usePaginatedQuery(api.notifications.page, { unreadOnly: false, ...(filter === 'all' ? {} : { type: filter }) }, { initialNumItems: 20 });
  const unread = useQuery(api.notifications.unreadCount, {}) ?? 0;
  const readAll = unread > 0 ? <TextButton title={t('Mark all read')} onPress={() => void markAllRead({})} /> : undefined;

  const open = (bookingId: string) => {
    if (role === 'tourist') router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId } });
    else if (role === 'driver' || role === 'guide') router.navigate(role === 'driver' ? '/driver' : '/guide');
  };

  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(20) : undefined} header={role === 'tourist' || role === 'admin' ? <Header title={t('Notifications')} /> : <TabHeader title={t('Updates')} right={readAll} />}>
      {top}
      {role === 'tourist' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-6 pb-2">
          {(['all', 'booking', 'promotion', 'system'] as const).map((f) => <Chip key={f} label={t(f === 'all' ? 'All' : KIND[f].label)} selected={filter === f} onPress={() => setFilter(f)} />)}
        </ScrollView>
      ) : null}
      {(role === 'tourist' || role === 'admin') && readAll ? <Box className="items-end px-6">{readAll}</Box> : null}
      {status === 'LoadingFirstPage' ? <Loading /> : rows.length === 0 ? <EmptyState title={t("You're all caught up")} body={t(role === 'admin' ? 'Staff notifications appear here.' : 'News about your bookings shows here.')} /> : (
        <Box className="mt-2 gap-3 px-6">
          {rows.map((n) => (
            <Card
              key={n._id}
              onPress={() => {
                if (!n.read) void markRead({ notificationId: n._id });
                if (role === 'admin' && n.staffQueue) {
                  router.navigate({ pathname: '/admin/reviews', params: { queue: n.staffQueue } });
                } else if (n.rideRequest && role === 'tourist') router.push('/tourist/book-ride');
                else if (n.bookingId) open(n.bookingId);
              }}
              className={cn('flex-row gap-4 p-4', !n.read && 'border-primary/30 bg-primary-soft')}>
              <IconTile Icon={KIND[n.type].Icon} tone={KIND[n.type].tone} />
              <Box className="flex-1">
                <Box className="flex-row justify-between gap-2">
                  <Text weight="bold" className="flex-1 text-sm">{n.title}</Text>
                  <Text className="text-xs text-muted">{ago(n._creationTime)}</Text>
                  {!n.read ? <Box className="mt-1.5 h-2 w-2 rounded-full" style={{ backgroundColor: colors.primary }} /> : null}
                </Box>
                <Text className="mt-1 text-sm leading-5 text-muted">{n.body}</Text>
                {n.stayCheck ? <StayCheck inquiryId={n.stayCheck} /> : null}
              </Box>
            </Card>
          ))}
        </Box>
      )}
    </Screen>
  );
}
