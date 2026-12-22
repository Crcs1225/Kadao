import { usePaginatedQuery, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { BedDouble, ChevronDown, ChevronRight, Hotel, ShieldCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';

import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';

import { ChipRow, Badge, Button, Chip, EmptyState, Header, ListSkeleton, RatingPill, RoundButton, Screen, SearchBar, Text } from '@/components/ui';
import { DirectoryCard } from '@/components/ui/directory-card';
import { HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';
import { stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';

import { StayPlaceholder } from './stay-placeholder';
import { TIER_BADGE } from './tier-badge';
import { TownDistance } from './town-distance';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'bookable', label: 'Book online' },
] as const;
const PAGE = 20;
const SORTS = { distance: 'Distance from town center', name: 'Name (A–Z)' } as const;

type Resort = FunctionReturnType<typeof api.catalog.resortDirectoryCards>[number];
type ResortId = Resort['_id'];
const canBook = (resort: Resort) => resort.canBookOnline && resort.bookingsOpen;

export function ResortsScreen() {
  const t = useT();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [sort, setSort] = useState<keyof typeof SORTS>('distance');
  const [sortOpen, setSortOpen] = useState(false);
  const [visible, setVisible] = useState(PAGE);
  const { tenantSlug, onDate } = useTenant();
  const { results, status, loadMore } = usePaginatedQuery(api.catalog.resortDirectoryIndex, { tenantSlug, onDate }, { initialNumItems: 100 });
  // Rank the directory index globally before requesting photos for the visible cards.
  useEffect(() => {
    if (status === 'CanLoadMore') loadMore(100);
  }, [status, loadMore]);

  const needle = q.trim().toLowerCase();
  const filtered = Boolean(needle) || filter !== 'all';
  const matches = results.filter((resort) =>
    (filter === 'all' || resort.bookable) &&
    (!needle || [resort.name, resort.description].some((text) => text.toLowerCase().includes(needle))));
  matches.sort((a, b) => {
    if (sort === 'distance' && a.kmFromTown !== b.kmFromTown) {
      return (a.kmFromTown ?? Infinity) - (b.kmFromTown ?? Infinity);
    }
    return a.name.localeCompare(b.name);
  });
  const ready = status === 'Exhausted';
  return (
    <Screen header={
      <VStack className="w-full max-w-[640px] self-center">
        <Header title={t('Resorts')} right={<RoundButton Icon={BedDouble} label={t('My stays')} onPress={() => router.push('/tourist/resorts/stays')} />} />
      </VStack>
    }>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-6">
        <VStack className="gap-3">
          <SearchBar placeholder={t('Search stays')} value={q} onChangeText={(value) => { setQ(value); setVisible(PAGE); }} />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: sortOpen }}
            onPress={() => setSortOpen(!sortOpen)}
            className="flex-row items-center justify-between gap-3 rounded-card border border-line bg-white px-5 py-3">
            <Text weight="semibold" className="flex-1">{t('Sort by {order}', { order: t(SORTS[sort]) })}</Text>
            <Icon as={ChevronDown} size="sm" className="text-primary" />
          </Pressable>
          {sortOpen ? (
            <VStack className="gap-1 rounded-card border border-line bg-white p-2">
              {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map((order) => (
                <Chip key={order} label={t(SORTS[order])} selected={sort === order}
                  onPress={() => { setSort(order); setSortOpen(false); setVisible(PAGE); }} />
              ))}
            </VStack>
          ) : null}
          {results.some((resort) => resort.bookable) ? (
            <ChipRow>
              {FILTERS.map((item) => <Chip key={item.id} label={t(item.label)} selected={filter === item.id} onPress={() => { setFilter(item.id); setVisible(PAGE); }} />)}
            </ChipRow>
          ) : null}
        </VStack>
        {!ready ? <ListSkeleton variant="media" /> : null}
        {ready && !matches.length ? (
          <EmptyState inset={false} Icon={Hotel} title={t(filtered ? 'Nothing matches' : 'No resorts listed yet.')}
            body={filtered ? t('Try another search or filter.') : undefined}
            action={filtered ? { title: t('Clear filters'), onPress: () => { setQ(''); setFilter('all'); } } : undefined} />
        ) : null}
        {ready && Array.from({ length: Math.ceil(Math.min(matches.length, visible) / PAGE) }, (_, index) => {
          const ids = matches.slice(index * PAGE, (index + 1) * PAGE).map((resort) => resort._id);
          return <ResortCardPage key={ids.join(',')} resortIds={ids} tenantSlug={tenantSlug} onDate={onDate} />;
        })}
        {ready && matches.length > visible ? (
          <Button title={t('Show more resorts')} variant="outline" onPress={() => setVisible((count) => count + PAGE)} />
        ) : null}

      </VStack>
    </Screen>
  );
}

function ResortCardPage({ resortIds, tenantSlug, onDate }: { resortIds: ResortId[]; tenantSlug: string; onDate: string }) {
  const cards = useQuery(api.catalog.resortDirectoryCards, { resortIds, tenantSlug, onDate });
  if (!cards) return <ListSkeleton variant="media" />;
  return cards.map((resort) => <ResortCard key={resort._id} resort={resort} />);
}

function ResortCard({ resort }: { resort: Resort }) {
  const t = useT();
  const tier = TIER_BADGE[resort.tier];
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
        {canBook(resort) ? <Badge label={t('Book online')} tone="neutral" /> : null}
        <RatingPill value={resort.rating} />
      </HStack>
      {resort.description ? <Text className="text-sm leading-5 text-muted" numberOfLines={2}>{resort.description}</Text> : null}
    </DirectoryCard>
  );
}
