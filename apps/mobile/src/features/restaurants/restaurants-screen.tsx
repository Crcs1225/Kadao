import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { usePaginatedQuery } from 'convex/react';
import { router } from 'expo-router';
import { Clock3, UtensilsCrossed } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Chip, EmptyState, Header, Loading, PlaceRow, Screen, SearchBar, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUri } from '@/lib/photos';
import { useTenant } from '@/lib/session';

import { CartButton } from './cart-button';

type Method = 'any' | 'dine_in' | 'pickup' | 'delivery';
const METHODS: { id: Method; label: string }[] = [
  { id: 'any', label: 'Any' },
  { id: 'dine_in', label: 'Dine-in' },
  { id: 'pickup', label: 'Pickup' },
  { id: 'delivery', label: 'Delivery' },
];
export const METHOD_LABEL = { dine_in: 'Dine-in', pickup: 'Pickup', delivery: 'Delivery' } as const;
const PAGE = 10;

/** Restaurants of the town, a page at a time, searched and filtered on the server. */
export function RestaurantsScreen() {
  const t = useT();
  const { tenantSlug } = useTenant();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState<Method>('any');
  useEffect(() => {
    const id = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const { results, status, loadMore } = usePaginatedQuery(api.restaurants.list, { tenantSlug, q: search, method }, { initialNumItems: PAGE });
  // Filters apply after paging: keep loading until a screenful shows.
  useEffect(() => {
    if (status === 'CanLoadMore' && results.length < PAGE) loadMore(PAGE);
  }, [status, results.length, loadMore]);

  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(PAGE) : undefined} header={<Header title={t('Restaurants')} right={<CartButton />} />}>
      <View className="gap-4 px-6">
        <SearchBar placeholder={t('Restaurant, cuisine or dish')} value={q} onChangeText={setQ} />
        <View className="flex-row flex-wrap gap-2">
          {METHODS.map((m) => <Chip key={m.id} label={t(m.label)} selected={method === m.id} onPress={() => setMethod(m.id)} />)}
        </View>
        {status === 'LoadingFirstPage' ? <Loading /> : null}
        {status === 'Exhausted' && results.length === 0 ? <EmptyState title={t('No restaurant matches')} body={t('Try another search or filter.')} /> : null}
        {results.map((r) => (
          <PlaceRow
            key={r._id}
            photo={imageUri(r.photoUrl)}
            Icon={UtensilsCrossed}
            tone="warning"
            title={r.name}
            subtitle={`${r.cuisine} · ${r.address}`}
            onPress={() => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } })}
            badge={<>{r.methods.map((m) => <Badge key={m} label={t(METHOD_LABEL[m])} />)}{r.acceptsEvents ? <Badge label={t('Events')} tone="neutral" /> : null}</>}>
            <View className="flex-row items-center gap-1"><Clock3 size={12} color={colors.muted} /><Text className="flex-1 text-xs text-muted" numberOfLines={1}>{r.openingHours}</Text></View>
            {r.priceRange ? <Text weight="semibold" className="text-xs">{pesoExact(r.priceRange.min)} – {pesoExact(r.priceRange.max)}</Text> : null}
          </PlaceRow>
        ))}
        {status === 'CanLoadMore' || status === 'LoadingMore' ? <Button title={t('Show more')} variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(PAGE)} /> : null}
      </View>
    </Screen>
  );
}
