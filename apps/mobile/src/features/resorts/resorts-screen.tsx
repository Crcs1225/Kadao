import { usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { BedDouble, ChevronRight, Hotel, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';

import { api } from '@kadao/backend/api';
import { rankResorts } from '@kadao/core';
import { colors } from '@kadao/ui';

import { Badge, Button, Chip, EmptyState, Header, ListSkeleton, RatingPill, RoundButton, Screen, SearchBar, Text } from '@/components/ui';
import { DirectoryCard } from '@/components/ui/directory-card';
import { HStack, Icon, VStack } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';
import { stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';

import { StayPlaceholder } from './stay-placeholder';
import { TIER_BADGE } from './tier-badge';
import { TownDistance } from './town-distance';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'bookable', label: 'Book online' },
  { id: 'inquiry', label: 'Inquiry only' },
] as const;
const PAGE = 20;

type Resort = FunctionReturnType<typeof api.catalog.resortDirectory>['page'][number];

export function ResortsScreen() {
  const t = useT();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const { tenantSlug, onDate } = useTenant();
  const { results, status, loadMore } = usePaginatedQuery(api.catalog.resortDirectory, { tenantSlug, onDate }, { initialNumItems: PAGE });

  const needle = q.trim().toLowerCase();
  const filtered = Boolean(needle) || filter !== 'all';
  const shown = rankResorts(results).filter((resort) =>
    (filter === 'all' || (filter === 'bookable' ? resort.canBookOnline && resort.bookingsOpen : !resort.canBookOnline)) &&
    (!needle || [resort.name, resort.description].some((text) => text.toLowerCase().includes(needle))));
  const noResults = status === 'Exhausted' && !shown.length;
  return (
    <Screen header={
      <VStack className="w-full max-w-[640px] self-center">
        <Header title={t('Resorts')} right={<RoundButton Icon={BedDouble} label={t('My stays')} onPress={() => router.push('/tourist/resorts/stays')} />} />
      </VStack>
    }>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-6">
        <VStack className="gap-3">
          <SearchBar placeholder={t('Search stays')} value={q} onChangeText={setQ} />
          <HStack className="flex-wrap gap-2">
            {FILTERS.map((item) => <Chip key={item.id} label={t(item.label)} selected={filter === item.id} onPress={() => setFilter(item.id)} />)}
          </HStack>
        </VStack>
        {!shown.length && (status === 'LoadingFirstPage' || status === 'LoadingMore') ? <ListSkeleton variant="media" /> : null}
        {noResults ? (
          <EmptyState Icon={Hotel} title={t(filtered ? 'Nothing matches' : 'No resorts listed yet.')}
            body={filtered ? t('Try another search or filter.') : undefined}
            action={filtered ? { title: t('Clear filters'), onPress: () => { setQ(''); setFilter('all'); } } : undefined} />
        ) : null}
        {!shown.length && status === 'CanLoadMore' ? <Text className="text-sm text-muted">{t('No matches in the results loaded so far.')}</Text> : null}
        {shown.map((resort) => <ResortCard key={resort._id} resort={resort} />)}
        {status === 'CanLoadMore' || status === 'LoadingMore' ? (
          <Button title={t('Show more resorts')} variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(PAGE)} />
        ) : null}

      </VStack>
    </Screen>
  );
}

function ResortCard({ resort }: { resort: Resort }) {
  const t = useT();
  const tier = TIER_BADGE[resort.tier];
  const bookingLabel = !resort.canBookOnline ? 'Inquiry only' : resort.bookingsOpen ? 'Book online' : 'Bookings not open';
  return (
    <DirectoryCard photo={stayCover(resort.cover, resort.demoMedia)} FallbackIcon={Hotel} hint={t('Open resort details')}
      placeholder={<StayPlaceholder stayType={resort.stayType} name={resort.name} iconSize={30} />}
      onPress={() => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: resort._id } })}>
      <HStack className="items-center justify-between gap-3">
        <Text weight="extrabold" className="min-w-0 flex-1 text-lg">{resort.name}</Text>
        <Icon as={ChevronRight} size="md" className="text-primary" />
      </HStack>
      <HStack className="flex-wrap items-center gap-2">
        {tier ? <Badge label={t(tier.label)} tone={tier.tone}
          icon={resort.tier === 'verified' ? <ShieldCheck size={12} color={colors.success} /> : undefined} /> : null}
        <TownDistance km={resort.kmFromTown} />
        {resort.trusted ? <Badge label={t('Kadao Trusted')} tone="warning" /> : null}
        <Badge label={t(bookingLabel)} tone="neutral" />
        <RatingPill value={resort.rating} />
      </HStack>
      {resort.description ? <Text className="text-sm leading-5 text-muted" numberOfLines={2}>{resort.description}</Text> : null}
    </DirectoryCard>
  );
}
