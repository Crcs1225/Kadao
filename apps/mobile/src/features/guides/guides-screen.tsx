import { usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { CalendarCheck, ChevronRight, UserRound } from 'lucide-react-native';
import { useState } from 'react';

import { api } from '@kadao/backend/api';

import { Avatar, Badge, Button, EmptyState, Header, InfoNote, ListSkeleton, RatingPill, RoundButton, Screen, SearchBar, Text } from '@/components/ui';
import { Card, Divider, HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';

import { FreePeople, useHasFreePeople } from './free-people';
const PAGE = 12;
type Guide = FunctionReturnType<typeof api.guides.directory>['page'][number];

export function GuidesScreen() {
  const t = useT();
  const { tenantSlug } = useTenant();
  const [query, setQuery] = useState('');
  const hasFree = useHasFreePeople();
  const needle = query.trim().toLowerCase();
  const { results, status, loadMore } = usePaginatedQuery(api.guides.directory, { tenantSlug }, { initialNumItems: PAGE });
  const shown = needle ? results.filter((guide) =>
    [guide.name, ...guide.specialties].some((text) => text.toLowerCase().includes(needle))) : results;
  const noResults = status === 'Exhausted' && !shown.length;
  return (
    <Screen header={
      <VStack className="w-full max-w-[640px] self-center">
        <Header title={t('Local guides')} right={<RoundButton Icon={CalendarCheck} label={t('My guide tours')} onPress={() => router.push('/tourist/guides/mine')} />} />
      </VStack>
    }>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-6">
        <SearchBar placeholder={t('Search by name or specialty')} value={query} onChangeText={setQuery} />
        {shown.length ? <InfoNote>{t('Pay your guide in cash on the day of the tour.')}</InfoNote> : null}
        {!shown.length && (status === 'LoadingFirstPage' || status === 'LoadingMore') ? <ListSkeleton /> : null}
        {noResults && !hasFree ? (
          <EmptyState inset={false} Icon={UserRound} title={t(needle ? 'Nothing matches' : 'No guides available right now')}
            body={t(needle ? 'Try another word.' : 'Check back later.')}
            action={needle ? { title: t('Clear search'), onPress: () => setQuery('') } : undefined} />
        ) : null}
        {!shown.length && status === 'CanLoadMore' ? <Text className="text-sm text-muted">{t('No matches in the results loaded so far.')}</Text> : null}
        {shown.map((guide) => <GuideCard key={guide._id} guide={guide} />)}
        {status === 'CanLoadMore' || status === 'LoadingMore' ? (
          <Button title={t('Show more guides')} variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(PAGE)} />
        ) : null}
        <FreePeople needle={needle} />
      </VStack>
    </Screen>
  );
}

function GuideCard({ guide }: { guide: Guide }) {
  const t = useT();
  const { name, rating, ratingCount, rates, specialties, toursServed } = guide;
  return (
    <Pressable accessibilityRole="button" accessibilityHint={t('Open guide profile')}
      onPress={() => router.push({ pathname: '/tourist/guides/[guideId]', params: { guideId: guide._id } })}
      className="rounded-card data-[active=true]:opacity-80">
      <Card size="sm">
        <HStack className="items-center gap-3">
          <Avatar name={name} size={52} />
          <VStack className="min-w-0 flex-1 gap-1">
            <Text weight="extrabold" className="text-lg">{name}</Text>
            {guide.trusted || ratingCount > 0 ? (
              <HStack className="flex-wrap items-center gap-2">
                {guide.trusted ? <Badge label={t('Kadao Trusted')} tone="warning" /> : null}
                {ratingCount > 0 ? <RatingPill value={rating} count={ratingCount} /> : null}
              </HStack>
            ) : null}
          </VStack>
          <Icon as={ChevronRight} size="md" className="text-primary" />
        </HStack>
        {guide.bio ? <Text className="text-sm leading-5 text-muted" numberOfLines={2}>{guide.bio}</Text> : null}
        {specialties.length ? <Text className="text-sm text-primary" numberOfLines={2}>{specialties.join(' · ')}</Text> : null}
        <Divider />
        <HStack className="flex-wrap items-baseline justify-between gap-2">
          <Text weight="bold" className="text-sm">{t('{price} / hour', { price: pesoExact(rates.hourly) })}</Text>
          {rates.fullDayPackage !== null ? <Text className="text-sm text-muted">{t('{price} full day', { price: pesoExact(rates.fullDayPackage) })}</Text> : null}
        </HStack>
        {toursServed > 0 ? <Text className="text-xs text-muted">{t(toursServed === 1 ? '{count} tour led' : '{count} tours led', { count: toursServed })}</Text> : null}
      </Card>
    </Pressable>
  );
}
