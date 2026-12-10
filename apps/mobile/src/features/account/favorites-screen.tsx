import { api } from '@kadao/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { HeartOff, Hotel, Route, UserCheck, UtensilsCrossed } from 'lucide-react-native';
import { View } from 'react-native';

import { Card, EmptyState, Header, Label, Loading, PlaceRow, RatingPill, RoundButton, Screen, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { mobileRoute } from '@/lib/routes';
import { imageUri } from '@/lib/photos';

const KIND = {
  stay: { label: 'Stays', Icon: Hotel, tone: 'pink' }, restaurant: { label: 'Restaurants', Icon: UtensilsCrossed, tone: 'warning' }, dish: { label: 'Dishes', Icon: UtensilsCrossed, tone: 'warning' },
  tour: { label: 'Tours', Icon: Route, tone: 'success' }, guide: { label: 'Guides', Icon: UserCheck, tone: 'accent' },
} as const;

/** Saved stays, restaurants, dishes, tours and guides, and favorite drivers. Tap the crossed heart to remove. */
export function FavoritesScreen() {
  const data = useQuery(api.favorites.list, {});
  const toggle = useMutation(api.favorites.toggle);
  if (data === undefined) return <Screen header={<Header title="Favorites" />}><Loading /></Screen>;
  const kinds = (Object.keys(KIND) as (keyof typeof KIND)[]).filter((k) => data.items.some((i) => i.kind === k));

  return (
    <Screen header={<Header title="Favorites" />}>
      <View className="gap-4 px-6">
        {data.items.length === 0 && data.drivers.length === 0 ? <EmptyState title="Nothing saved yet" body="Tap the heart on a stay, restaurant, dish, tour or guide to save it here." /> : null}
        {kinds.map((k) => (
          <View key={k} className="gap-2">
            <Label>{KIND[k].label}</Label>
            {data.items.filter((i) => i.kind === k).map((i) => {
              const to = mobileRoute(i.href);
              return (
                <PlaceRow key={`${i.kind}:${i.targetId}`} photo={imageUri(i.image)} Icon={KIND[k].Icon} tone={KIND[k].tone} title={i.title} subtitle={i.subtitle} onPress={to ? () => router.push(to) : undefined}
                  badge={i.price !== null ? <Text weight="semibold" className="text-sm">{pesoExact(i.price)}</Text> : undefined}
                  right={<RoundButton Icon={HeartOff} label={`Remove ${i.title} from favorites`} onPress={() => void toggle({ kind: i.kind, targetId: i.targetId, favorite: false })} />} />
              );
            })}
          </View>
        ))}
        {data.drivers.length ? (
          <View className="gap-2">
            <Label>Favorite drivers</Label>
            {data.drivers.map((d) => (
              <Card key={d.driverId} className="flex-row items-center gap-3">
                {d.photoUrl ? <Image source={{ uri: imageUri(d.photoUrl)! }} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="cover" /> : null}
                <View className="flex-1">
                  <Text weight="bold">{d.name}</Text>
                  <Text className="text-xs text-muted">{d.vehicle}</Text>
                </View>
                <RatingPill value={d.rating} />
              </Card>
            ))}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
