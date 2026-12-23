import { usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { ChevronRight, Clock3, MapPin, UtensilsCrossed } from 'lucide-react-native';
import { useEffect, useState } from 'react';

import { api } from '@kadao/backend/api';

import { ChipRow, Badge, Button, Chip, EmptyState, Header, ListSkeleton, Screen, SearchBar, Text } from '@/components/ui';
import { DirectoryCard } from '@/components/ui/directory-card';
import { Box, Divider, HStack, Icon, VStack } from '@/components/ui/gluestack';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUri } from '@/lib/photos';
import { useTenant } from '@/lib/session';

import { CartFab } from './cart-fab';

export const METHOD_LABEL = { dine_in: 'Dine-in', pickup: 'Pickup', delivery: 'Delivery' } as const;
const METHODS = ['any', 'dine_in', 'pickup', 'delivery'] as const;
const PAGE = 10;

type Restaurant = FunctionReturnType<typeof api.restaurants.list>['page'][number];

export function RestaurantsScreen() {
  const t = useT();
  const { tenantSlug } = useTenant();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState<(typeof METHODS)[number]>('any');
  useEffect(() => {
    const id = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);

  const { results, status, loadMore } = usePaginatedQuery(api.restaurants.list, { tenantSlug, q: search, method }, { initialNumItems: PAGE });
  // Server filters can leave a short or empty page before later matches.
  useEffect(() => {
    if (status === 'CanLoadMore' && results.length < PAGE) loadMore(PAGE);
  }, [status, results.length, loadMore]);

  const filtered = Boolean(q.trim()) || method !== 'any';
  const noResults = status === 'Exhausted' && !results.length;
  return (
    <Box className="flex-1">
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(PAGE) : undefined} header={
      <VStack className="w-full max-w-[640px] self-center">
        <Header title={t('Restaurants')} />
      </VStack>
    }>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-6">
        <VStack className="gap-3">
          <SearchBar placeholder={t('Search restaurants')} value={q} onChangeText={setQ} />
          <ChipRow>
            {METHODS.map((value) => (
              <Chip key={value} label={value === 'any' ? t('All') : value === 'pickup' ? t('Food pickup') : t(METHOD_LABEL[value])}
                selected={method === value} onPress={() => setMethod(value)} />
            ))}
          </ChipRow>
        </VStack>

        {!results.length && !noResults ? <ListSkeleton variant="media" /> : null}
        {noResults ? (
          <EmptyState inset={false} Icon={UtensilsCrossed}
            title={t(filtered ? 'No restaurant matches' : 'No restaurants listed yet.')}
            body={filtered ? t('Try another search or filter.') : undefined}
            action={filtered ? { title: t('Clear filters'), onPress: () => { setQ(''); setSearch(''); setMethod('any'); } } : undefined} />
        ) : null}
        {results.map((restaurant) => <RestaurantCard key={restaurant._id} restaurant={restaurant} />)}
        {results.length > 0 && (status === 'CanLoadMore' || status === 'LoadingMore') ? (
          <Button title={t('Show more restaurants')} variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(PAGE)} />
        ) : null}
      </VStack>
    </Screen>
    <CartFab />
    </Box>
  );
}

function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  const t = useT();
  const { photoUrl, name, cuisine, address, openingHours, methods, acceptsEvents, priceRange, dishes } = restaurant;
  const hasMenuInfo = priceRange || dishes > 0;
  return (
    <DirectoryCard photo={imageUri(photoUrl)} FallbackIcon={UtensilsCrossed} hint={t('Open restaurant menu')}
      onPress={() => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: restaurant._id } })}>
      <HStack className="items-center justify-between gap-3">
        <VStack className="min-w-0 flex-1 gap-0.5">
          <Text weight="extrabold" numberOfLines={2} className="text-lg">{name}</Text>
          {cuisine ? <Text weight="semibold" className="text-sm text-primary">{cuisine}</Text> : null}
          {restaurant.trusted ? <Badge label={t('Kadao Trusted')} tone="warning" /> : restaurant.verified ? <Badge label={t('Verified')} tone="primary" /> : null}
        </VStack>
        <Icon as={ChevronRight} size="md" className="text-primary" />
      </HStack>

      {address || openingHours ? (
        <VStack className="gap-1.5">
          {address ? <HStack className="items-start gap-2">
            <Icon as={MapPin} size="sm" className="mt-0.5 text-muted" />
            <Text className="flex-1 text-sm text-muted" numberOfLines={2}>{address}</Text>
          </HStack> : null}
          {openingHours ? <HStack className="items-start gap-2">
            <Icon as={Clock3} size="sm" className="mt-0.5 text-muted" />
            <Text className="flex-1 text-sm text-muted" numberOfLines={2}>{openingHours}</Text>
          </HStack> : null}
        </VStack>
      ) : null}

      <HStack className="flex-wrap gap-1.5">
        {methods.map((value) => <Badge key={value} label={t(value === 'pickup' ? 'Food pickup' : METHOD_LABEL[value])} />)}
        {acceptsEvents ? <Badge label={t('Events')} tone="neutral" /> : null}
      </HStack>

      {hasMenuInfo ? <>
        <Divider />
        <HStack className="flex-wrap items-center justify-between gap-2">
          {dishes > 0 ? <Text className="text-sm text-muted">{t(dishes === 1 ? '{count} dish' : '{count} dishes', { count: dishes })}</Text> : null}
          {priceRange ? <Text weight="bold" className="text-sm">
            {priceRange.min === priceRange.max ? pesoExact(priceRange.min) : pesoExact(priceRange.min) + ' – ' + pesoExact(priceRange.max)}
          </Text> : null}
        </HStack>
      </> : null}
    </DirectoryCard>
  );
}
