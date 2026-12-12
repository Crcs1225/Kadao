import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { usePaginatedQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Clock3, MapPin, Search, UtensilsCrossed } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Chip, EmptyState, Header, Input, ListSkeleton, Screen, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';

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
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(PAGE) : undefined} header={<Header title="Restaurants" />}>
      <View className="gap-4 px-6">
        <Input
          icon={<Search size={18} color={colors.muted} />}
          placeholder="Name, cuisine or dish"
          value={q}
          onChangeText={setQ}
          accessibilityLabel="Search restaurants"
        />
        <View className="flex-row flex-wrap gap-2">
          {METHODS.map((m) => (
            <Chip key={m.id} label={m.label} selected={method === m.id} onPress={() => setMethod(m.id)} />
          ))}
        </View>
        {status === 'LoadingFirstPage' ? <ListSkeleton variant="media" /> : null}
        {status === 'Exhausted' && results.length === 0 ? (
          <EmptyState
            Icon={UtensilsCrossed}
            title="No restaurant matches"
            body="Try another search or filter."
            action={{
              title: 'Clear filters',
              onPress: () => {
                setQ('');
                setMethod('any');
              },
            }}
          />
        ) : null}
        {results.map((r, i) => (
          <Card
            key={r._id}
            index={i}
            onPress={() => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } })}
            className="flex-row gap-4">
            {r.photoUrl ? (
              <Image source={{ uri: r.photoUrl }} style={{ width: 80, height: 80, borderRadius: 16 }} contentFit="cover" />
            ) : (
              <View className="h-20 w-20 items-center justify-center rounded-2xl bg-primary-soft">
                <UtensilsCrossed size={24} color={colors.primary} />
              </View>
            )}
            <View className="flex-1 gap-1">
              <Text weight="bold" className="text-base">
                {r.name}
              </Text>
              <Text weight="semibold" className="text-xs text-primary">
                {r.cuisine}
              </Text>
              <View className="flex-row items-center gap-1">
                <MapPin size={12} color={colors.muted} />
                <Text className="flex-1 text-xs text-muted" numberOfLines={1}>
                  {r.address}
                </Text>
              </View>
              <View className="flex-row items-center gap-1">
                <Clock3 size={12} color={colors.muted} />
                <Text className="flex-1 text-xs text-muted" numberOfLines={1}>
                  {r.openingHours}
                </Text>
              </View>
              <View className="mt-1 flex-row flex-wrap gap-1">
                {r.methods.map((m) => (
                  <Badge key={m} label={METHOD_LABEL[m]} />
                ))}
                {r.acceptsEvents ? <Badge label="Events" tone="neutral" /> : null}
              </View>
              {r.priceRange ? (
                <Text className="text-xs text-muted">
                  {r.dishes} dishes · {pesoExact(r.priceRange.min)} – {pesoExact(r.priceRange.max)}
                </Text>
              ) : null}
            </View>
          </Card>
        ))}
        {status === 'CanLoadMore' || status === 'LoadingMore' ? (
          <Button title="Show more restaurants" variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(PAGE)} />
        ) : null}
      </View>
    </Screen>
  );
}
