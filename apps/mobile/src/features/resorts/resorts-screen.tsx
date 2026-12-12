import { api } from '@kadao/backend/api';
import { rankResorts } from '@kadao/core';
import { colors } from '@kadao/ui';
import { usePaginatedQuery } from 'convex/react';
import { router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { View } from 'react-native';

import { Badge, Button, Card, Header, InfoNote, Label, ListSkeleton, RatingPill, Screen, Text } from '@/components/ui';
import { useTenant } from '@/lib/session';

import { TIER_BADGE } from './tier-badge';

const STAY_STATUS: Record<string, string> = { requested: 'Waiting for the resort', confirmed: 'Confirmed', declined: 'Declined', inquiry: 'Inquiry sent' };

/** Draft 03 — Resort Browse (D-08). Ranked by permit tier, then rating. Only verified resorts take online requests. */
export function ResortsScreen() {
  const { tenantSlug, onDate } = useTenant();
  const resorts = usePaginatedQuery(api.catalog.resortDirectory, { tenantSlug, onDate }, { initialNumItems: 20 });
  const { results: mine, status, loadMore } = usePaginatedQuery(api.resorts.myStayPage, {}, { initialNumItems: 15 });

  return (
    <Screen
      onEndReached={status === 'CanLoadMore' ? () => loadMore(15) : undefined}
      header={
        <Header
          title="Resorts"
          right={
            <Button title="My stays" variant="ghost" className="min-h-10 px-1" textClassName="text-sm" onPress={() => router.push('/tourist/resorts/stays')} />
          }
        />
      }>
      <View className="gap-4 px-6">
        <InfoNote>Verified resorts have a valid business permit on file with the LGU. Others take inquiries only.</InfoNote>
        {resorts.status === 'LoadingFirstPage' ? <ListSkeleton /> : null}
        {rankResorts(resorts.results).map((r, i) => (
          <Card key={r._id} index={i} onPress={() => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: r._id } })} className="gap-2">
            <View className="flex-row items-start justify-between gap-3">
              <Text weight="bold" className="flex-1 text-base">
                {r.name}
              </Text>
              <RatingPill value={r.rating} />
            </View>
            <Text className="text-xs text-muted" numberOfLines={2}>
              {r.description}
            </Text>
            <View className="flex-row items-center gap-2">
              <Badge
                label={TIER_BADGE[r.tier].label}
                tone={TIER_BADGE[r.tier].tone}
                icon={r.tier === 'verified' ? <ShieldCheck size={10} color={colors.success} /> : undefined}
              />
              {!r.canBookOnline ? <Text className="text-xs text-faint">Inquiry only</Text> : null}
            </View>
          </Card>
        ))}

        {resorts.status === 'CanLoadMore' || resorts.status === 'LoadingMore' ? (
          <Button title="Show more resorts" loading={resorts.status === 'LoadingMore'} onPress={() => resorts.loadMore(20)} />
        ) : null}

        {mine.length > 0 ? (
          <View className="mt-4 gap-3">
            <Label>Your requests</Label>
            {mine.map((s, i) => (
              <Card key={s._id} index={i} className="gap-1">
                <View className="flex-row items-center justify-between">
                  <Text weight="bold">{s.resortName}</Text>
                  <Badge
                    label={s.completedAt !== null ? 'Completed' : (STAY_STATUS[s.status] ?? s.status)}
                    tone={s.status === 'confirmed' ? 'success' : s.status === 'declined' ? 'danger' : 'primary'}
                  />
                </View>
                <Text className="text-xs text-muted">{s.roomName ? `${s.roomName} · ${s.checkIn} → ${s.checkOut}` : s.message}</Text>
                {s.reply ? <Text className="text-sm text-ink">Reply: “{s.reply}”</Text> : null}
                {s.pickupBookingId ? <Text className="text-xs text-primary">The resort booked a pick-up ride for you. See Trips.</Text> : null}
              </Card>
            ))}
            {status === 'CanLoadMore' || status === 'LoadingMore' ? (
              <Button title="Show older stays" loading={status === 'LoadingMore'} onPress={() => loadMore(15)} />
            ) : null}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
