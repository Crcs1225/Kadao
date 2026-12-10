import { api } from '@kadao/backend/api';
import { TRIP_LABEL } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Car, MapPin } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { Badge, Card, Chip, EmptyState, Screen, Text } from '@/components/ui';
import { pesoExact, shortDateTime } from '@/lib/format';
import { pickupTimeLabel } from '@/lib/time';
import { useT } from '@/lib/i18n';

type Tab = 'all' | 'upcoming' | 'completed' | 'cancelled';
const TAB_LABEL: Record<Tab, string> = { all: 'All', upcoming: 'Upcoming', completed: 'Completed', cancelled: 'Cancelled' };
const UPCOMING = new Set(['pending_payment', 'offering', 'accepted', 'in_progress']);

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
  const bookings = useQuery(api.bookings.mine, {});
  const [tab, setTab] = useState<Tab>('all');

  const rows = (bookings ?? []).filter((b) =>
    tab === 'all' ? true : tab === 'upcoming' ? UPCOMING.has(b.status) : tab === 'completed' ? b.status === 'completed' : b.status === 'cancelled' || b.status === 'no_show',
  );

  return (
    <Screen>
      <Text weight="extrabold" className="px-6 pt-6 text-2xl tracking-tight">
        {t("Trip History")}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-6 py-5">
        {(['all', 'upcoming', 'completed', 'cancelled'] as const).map((x) => (
          <Chip key={x} label={t(TAB_LABEL[x])} selected={tab === x} onPress={() => setTab(x)} />
        ))}
      </ScrollView>
      {!bookings ? (
        <ActivityIndicator color={colors.primary} />
      ) : rows.length === 0 ? (
        <EmptyState title={t("No trips here yet")} body={t('Book a private ride from Home.')} />
      ) : (
        <View className="gap-4 px-6">
          {rows.map((b) => {
            const s = STATUS[b.dispatchScheduled ? 'scheduled' : b.status] ?? STATUS.offering!;
            return (
              <Card key={b._id} onPress={() => router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: b._id } })} className="gap-3">
                <View className="flex-row items-start gap-2">
                  <View className="flex-1 flex-row items-center gap-3">
                    <View className="h-11 w-11 items-center justify-center rounded-2xl bg-primary-soft">
                      <Car size={20} color={colors.primary} />
                    </View>
                    <View className="flex-1">
                      <Text weight="bold">{b.kind === 'tour' ? t('Tour package') : b.charter ? t(TRIP_LABEL[b.charter.tripType]) : t('Ride')}</Text>
                      <Text className="text-xs text-muted">{b.pickupAt != null ? pickupTimeLabel(b.pickupAt) : shortDateTime(b._creationTime)}</Text>
                    </View>
                  </View>
                  <Badge label={t(s.label)} tone={s.tone} />
                </View>
                <View className="flex-row items-center gap-2">
                  <MapPin size={14} color={colors.faint} />
                  <Text className="flex-1 text-sm" numberOfLines={1}>
                    {b.pickup} → <Text weight="semibold">{b.destinationName}</Text>
                  </Text>
                  <Text weight="bold" className="text-primary">
                    {pesoExact(b.quote.total)}
                  </Text>
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
