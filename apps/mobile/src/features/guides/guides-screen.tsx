import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { usePaginatedQuery } from 'convex/react';
import { router } from 'expo-router';
import { BadgeCheck, Star, UserRound } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Avatar, Badge, Button, Card, EmptyState, Header, InfoNote, ListSkeleton, Screen, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';

/** LGU-certified local guides (P2-02). Request a day; the guide is paid in cash on the day. */
export function GuidesScreen() {
  const { tenantSlug } = useTenant();
  const { results, status, loadMore } = usePaginatedQuery(api.guides.directory, { tenantSlug }, { initialNumItems: 12 });
  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(12) : undefined} header={<Header title="Local guides" />}>
      <Box className="gap-4 px-6">
        <InfoNote>LGU-certified guides, some with a photographer add-on. Nothing is paid in the app: you pay your guide in cash on the day.</InfoNote>
        <Button title="Your guide tours" variant="outline" onPress={() => router.push('/tourist/guides/mine')} />
        {status === 'LoadingFirstPage' ? <ListSkeleton /> : null}
        {status !== 'LoadingFirstPage' && results.length === 0 ? (
          <EmptyState Icon={UserRound} title="No guides available right now" body="Check back later." />
        ) : null}
        {results.map((g, i) => (
          <Card key={g._id} index={i} onPress={() => router.push({ pathname: '/tourist/guides/[guideId]', params: { guideId: g._id } })} className="gap-2">
            <Box className="flex-row items-center justify-between gap-3">
              <Avatar name={g.name} size={44} />
              <Text weight="bold" className="flex-1 text-base">
                {g.name}
              </Text>
              <Badge label="Certified" tone="success" icon={<BadgeCheck size={12} color={colors.success} />} />
            </Box>
            {g.ratingCount > 0 ? (
              <Box className="flex-row items-center gap-1">
                <Star size={14} color={colors.star} fill={colors.star} />
                <Text className="text-xs text-muted">
                  {g.rating.toFixed(1)} ({g.ratingCount}) · {g.toursServed} tours
                </Text>
              </Box>
            ) : null}
            <Text className="text-sm text-muted" numberOfLines={2}>
              {g.bio}
            </Text>
            {g.specialties.length ? <Text className="text-xs text-primary">{g.specialties.join(' · ')}</Text> : null}
            <Text weight="bold" className="text-sm">
              {pesoExact(g.rates.hourly)} / hour{g.rates.fullDayPackage !== null ? ` · full day ${pesoExact(g.rates.fullDayPackage)}` : ''}
            </Text>
          </Card>
        ))}
        {status === 'CanLoadMore' ? <Button title="Show more guides" variant="outline" onPress={() => loadMore(12)} /> : null}
      </Box>
    </Screen>
  );
}
