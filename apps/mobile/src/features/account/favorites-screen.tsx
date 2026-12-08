import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Card, EmptyState, Header, Label, RatingPill, Screen, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { mobileRoute } from '@/lib/routes';
import { imageUri } from '@/lib/photos';

const KIND = { stay: 'Stays', restaurant: 'Restaurants', dish: 'Dishes', tour: 'Tours', guide: 'Guides' } as const;

/** Saved stays, restaurants, dishes, tours and guides, and favorite drivers. Tap the heart to remove. */
export function FavoritesScreen() {
  const data = useQuery(api.favorites.list, {});
  const toggle = useMutation(api.favorites.toggle);
  if (data === undefined) return <Screen header={<Header title="Favorites" />}><ActivityIndicator className="mt-10" color={colors.primary} /></Screen>;
  const kinds = (Object.keys(KIND) as (keyof typeof KIND)[]).filter((k) => data.items.some((i) => i.kind === k));

  return (
    <Screen header={<Header title="Favorites" />}>
      <View className="gap-4 px-6">
        {data.items.length === 0 && data.drivers.length === 0 ? <EmptyState title="Nothing saved yet" body="Tap the heart on a stay, restaurant, dish, tour or guide on the web to save it here." /> : null}
        {kinds.map((k) => (
          <View key={k} className="gap-2">
            <Label>{KIND[k]}</Label>
            {data.items.filter((i) => i.kind === k).map((i) => {
              const to = mobileRoute(i.href);
              return (
                <Card key={`${i.kind}:${i.targetId}`} onPress={to ? () => router.push(to) : undefined} className="flex-row items-center gap-3">
                  {i.image ? <Image source={{ uri: imageUri(i.image)! }} style={{ width: 52, height: 52, borderRadius: 12 }} contentFit="cover" /> : null}
                  <View className="flex-1">
                    <Text weight="bold">{i.title}</Text>
                    <Text className="text-xs text-muted" numberOfLines={1}>{i.subtitle}</Text>
                    {i.price !== null ? <Text weight="semibold" className="text-sm">{pesoExact(i.price)}</Text> : null}
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${i.title} from favorites`} onPress={() => void toggle({ kind: i.kind, targetId: i.targetId, favorite: false })} className="h-11 w-11 items-center justify-center">
                    <Heart size={20} color={colors.primary} fill={colors.primary} />
                  </Pressable>
                </Card>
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
