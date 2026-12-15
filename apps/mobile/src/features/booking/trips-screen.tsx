import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { usePaginatedQuery } from 'convex/react';
import { router } from 'expo-router';
import { CalendarClock, Car, CheckCircle2, List, MapPin, XCircle } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Box, HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';

import { Badge, Button, Card, EmptyState, ListSkeleton, PageTitle, Screen, Text } from '@/components/ui';
import { SafetyButton } from '@/features/safety/safety-button';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';
import { pesoExact, shortDateTime } from '@/lib/format';
import { pickupTimeLabel } from '@/lib/time';

const FILTER_ROWS = [
  [{ id: 'all', label: 'All', Glyph: List }, { id: 'upcoming', label: 'Upcoming', Glyph: CalendarClock }],
  [{ id: 'completed', label: 'Completed', Glyph: CheckCircle2 }, { id: 'cancelled', label: 'Cancelled', Glyph: XCircle }],
] as const;
type Tab = (typeof FILTER_ROWS)[number][number]['id'];
const PAGE = 12;

const STATUS: Record<string, { label: string; tone: 'primary' | 'success' | 'warning' | 'neutral' | 'danger' }> = {
  pending_payment: { label: 'Unpaid', tone: 'warning' },
  offering: { label: 'Finding driver', tone: 'primary' },
  scheduled: { label: 'Scheduled', tone: 'primary' },
  accepted: { label: 'Upcoming', tone: 'primary' },
  in_progress: { label: 'On trip', tone: 'primary' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  no_show: { label: 'No-show', tone: 'danger' },
};

/** Draft 06 — Trip History. */
export function TripsScreen() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('all');
  const { results: rows, status, loadMore } = usePaginatedQuery(api.bookings.history, { status: tab, kind: 'all' }, { initialNumItems: PAGE });
  useEffect(() => {
    if (status === 'CanLoadMore' && rows.length === 0) loadMore(PAGE);
  }, [status, rows.length, loadMore]);

  const empty = rows.length === 0 && status === 'Exhausted';
  return (
    <Screen
      header={<PageTitle title={t('Your trips')} subtitle={t('Rides and tours, newest first.')} right={<SafetyButton />} />}
      onEndReached={status === 'CanLoadMore' && rows.length ? () => loadMore(PAGE) : undefined}>
      <VStack accessibilityRole="tablist" className="gap-2 px-6 py-4">
        {FILTER_ROWS.map((filters) => (
          <HStack key={filters[0].id} className="gap-2">
            {filters.map(({ id, label, Glyph }) => {
              const selected = tab === id;
              return (
                <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected }}
                  onPress={() => setTab(id)}
                  className={cn('min-h-12 min-w-0 flex-1 flex-row items-center gap-2 rounded-input border px-3 py-2 data-[active=true]:opacity-70',
                    selected ? 'border-primary bg-primary text-white' : 'border-line bg-white')}>
                  <Icon as={Glyph} size="sm" className={selected ? 'text-white' : 'text-primary'} />
                  <Text weight="bold" className={cn('min-w-0 flex-1 text-sm', selected ? 'text-white' : 'text-ink')}>{t(label)}</Text>
                </Pressable>
              );
            })}
          </HStack>
        ))}
      </VStack>
      {rows.length === 0 && !empty ? <Box className="px-6"><ListSkeleton /></Box> : empty ? (
        tab === 'all' ? (
          <EmptyState Icon={Car} title={t('No trips here yet')} body={t('Book a ride from Home and it shows up here.')}
            action={{ title: t('Book a ride'), onPress: () => router.push('/tourist/book-ride') }} />
        ) : (
          <EmptyState Icon={Car} title={t('No trips match this filter')}
            action={{ title: t('Show all trips'), onPress: () => setTab('all') }} />
        )
      ) : (
        <Box className="gap-4 px-6">
          {rows.map((b, i) => {
            const s = STATUS[b.dispatchScheduled ? 'scheduled' : b.status];
            const title = b.kind === 'tour' || b.tour || /^(?:Half|Whole)-day tour(?:[: ]|$)/i.test(b.destinationName)
              ? 'Tour'
              : b.returnOf ? 'Return ride' : b.kind === 'ride' ? 'Ride' : 'Trip';
            return (
              <Card
                key={b._id}
                index={i}
                onPress={() => router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: b._id } })}
                className="gap-3">
                <Box className="flex-row items-start gap-2">
                  <Box className="flex-1 flex-row items-center gap-3">
                    <Box className="h-11 w-11 items-center justify-center rounded-2xl bg-primary-soft">
                      <Car size={20} color={colors.primary} />
                    </Box>
                    <Box className="flex-1">
                      <Text weight="bold">{t(title)}</Text>
                      <Text className="text-xs text-muted">{b.pickupAt != null ? pickupTimeLabel(b.pickupAt) : shortDateTime(b._creationTime)}</Text>
                    </Box>
                  </Box>
                  {s ? <Badge label={t(s.label)} tone={s.tone} /> : null}
                </Box>
                <Box className="flex-row items-center gap-2">
                  <MapPin size={16} color={colors.muted} />
                  <Box className="min-w-0 flex-1">
                    <Text className="text-xs text-muted">{b.pickup}</Text>
                    <Text weight="semibold" className="text-sm">{b.destinationName}</Text>
                  </Box>
                  <Text weight="bold" className="text-primary">
                    {pesoExact(b.quote.total)}
                  </Text>
                </Box>
              </Card>
            );
          })}
          {status === 'CanLoadMore' || status === 'LoadingMore' ? (
            <Button title={t('Show more trips')} variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(PAGE)} />
          ) : null}
        </Box>
      )}
    </Screen>
  );
}
