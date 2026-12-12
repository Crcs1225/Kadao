import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { View } from 'react-native';

import { Pressable as GPressable } from '@/components/ui/gluestack';
import { Avatar, Card, EmptyState, Header, Icon, ListSkeleton, PhotoViewer, RatingPill, Screen, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { mobileRoute } from '@/lib/routes';

const KIND = { stay: 'Stays', restaurant: 'Restaurants', dish: 'Dishes', tour: 'Tours', guide: 'Guides' } as const;

/** Saved stays, restaurants, dishes, tours and guides, and favorite drivers. Tap the heart to remove. */
export function FavoritesScreen() {
  const data = useQuery(api.favorites.list, {});
  const toggle = useMutation(api.favorites.toggle);
  if (data === undefined)
    return (
      <Screen header={<Header title="Favorites" />}>
        <ListSkeleton variant="media" />
      </Screen>
    );
  const kinds = (Object.keys(KIND) as (keyof typeof KIND)[]).filter((k) => data.items.some((i) => i.kind === k));

  return (
    <Screen header={<Header title="Favorites" />}>
      <View className="gap-4 px-6">
        {data.items.length === 0 && data.drivers.length === 0 ? (
          <EmptyState Icon={Heart} title="Nothing saved yet" body="Tap the heart on a stay, restaurant, dish, tour or guide on the web to save it here." />
        ) : null}
        {kinds.map((k) => (
          <View key={k} className="gap-2">
            <Text weight="bold" className="px-1 text-xs uppercase tracking-wider text-muted">
              {KIND[k]}
            </Text>
            {data.items
              .filter((i) => i.kind === k)
              .map((i, n) => {
                const to = mobileRoute(i.href);
                return (
                  <Card key={`${i.kind}:${i.targetId}`} index={n} onPress={to ? () => router.push(to) : undefined} className="flex-row items-center gap-3 p-4">
                    {i.image ? (
                      <PhotoViewer images={[{ url: i.image, alt: i.title }]}>
                        <Image source={{ uri: i.image }} style={{ width: 60, height: 60, borderRadius: 16 }} contentFit="cover" />
                      </PhotoViewer>
                    ) : (
                      <View className="h-[60px] w-[60px] items-center justify-center rounded-input bg-pink">
                        <Icon as={Heart} size="lg" className="text-ink" />
                      </View>
                    )}
                    <View className="flex-1">
                      <Text weight="bold">{i.title}</Text>
                      <Text className="text-xs text-muted" numberOfLines={1}>
                        {i.subtitle}
                      </Text>
                      {i.price !== null ? (
                        <Text weight="semibold" className="text-sm">
                          {pesoExact(i.price)}
                        </Text>
                      ) : null}
                    </View>
                    <GPressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${i.title} from favorites`}
                      onPress={() => void toggle({ kind: i.kind, targetId: i.targetId, favorite: false })}
                      className="h-11 w-11 items-center justify-center rounded-full bg-pink/60 data-[active=true]:scale-75">
                      <Heart size={20} color={colors.danger} fill={colors.danger} />
                    </GPressable>
                  </Card>
                );
              })}
          </View>
        ))}
        {data.drivers.length ? (
          <View className="gap-2">
            <Text weight="bold" className="px-1 text-xs uppercase tracking-wider text-muted">
              Favorite drivers
            </Text>
            {data.drivers.map((d, i) => (
              <Card key={d.driverId} index={i} className="flex-row items-center gap-3">
                {d.photoUrl ? (
                  <Image source={{ uri: d.photoUrl }} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="cover" />
                ) : (
                  <Avatar name={d.name} size={44} />
                )}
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
