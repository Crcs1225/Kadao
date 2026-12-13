import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Car, MapPin } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Card, Chip, EmptyState, PageTitle, Screen, Text } from '@/components/ui';
import { pesoExact, shortDateTime } from '@/lib/format';
import { pickupTimeLabel } from '@/lib/time';

type Tab = 'all' | 'upcoming' | 'completed' | 'cancelled';
const UPCOMING = new Set(['pending_payment', 'offering', 'accepted', 'in_progress', 'scheduled']);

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
  const bookings = useQuery(api.bookings.mine, {});
  const [tab, setTab] = useState<Tab>('all');

  const rows = (bookings ?? []).filter((b) =>
    tab === 'all'
      ? true
      : tab === 'upcoming'
        ? UPCOMING.has(b.status)
        : tab === 'completed'
          ? b.status === 'completed'
          : b.status === 'cancelled' || b.status === 'no_show',
  );

  return (
    <Screen>
      <PageTitle title="Your trips" subtitle="Rides and tours, newest first." />
      <Box className="flex-row flex-wrap gap-2 px-6 py-5">
        {(['all', 'upcoming', 'completed', 'cancelled'] as const).map((t) => (
          <Chip key={t} label={t[0]!.toUpperCase() + t.slice(1)} selected={tab === t} onPress={() => setTab(t)} />
        ))}
      </Box>
      {!bookings ? (
        <ActivityIndicator color={colors.primary} />
      ) : rows.length === 0 ? (
        <EmptyState
          Icon={Car}
          title="No trips here yet"
          body="Book a ride from Home and it shows up here."
          action={{ title: 'Book a ride', onPress: () => router.push('/tourist/book-ride') }}
        />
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
                      <Text weight="bold">{title}</Text>
                      <Text className="text-xs text-muted">{b.pickupAt != null ? pickupTimeLabel(b.pickupAt) : shortDateTime(b._creationTime)}</Text>
                    </Box>
                  </Box>
                  {s ? <Badge label={s.label} tone={s.tone} /> : null}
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
        </Box>
      )}
    </Screen>
  );
}
