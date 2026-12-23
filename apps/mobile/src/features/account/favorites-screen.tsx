import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Heart, Hotel, Route, UserRound, UtensilsCrossed } from 'lucide-react-native';


import { Box, Pressable as GPressable } from '@/components/ui/gluestack';
import { Avatar, Card, EmptyState, Header, IconTile, ListSkeleton, PhotoViewer, RatingPill, Screen, Text, useNotify } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { imageUri } from '@/lib/photos';
import { mobileRoute } from '@/lib/routes';

const KIND = { stay: 'Stays', restaurant: 'Restaurants', dish: 'Dishes', tour: 'Tours', guide: 'Guides' } as const;

/** What it is, when it has no photo (a heart there looked like a second Remove button). */
const NO_PHOTO = {
  stay: { Icon: Hotel, tone: 'pink' }, restaurant: { Icon: UtensilsCrossed, tone: 'warning' }, dish: { Icon: UtensilsCrossed, tone: 'warning' },
  tour: { Icon: Route, tone: 'success' }, guide: { Icon: UserRound, tone: 'accent' },
} as const;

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
      <Box className="gap-4 px-6">
        {data.items.length === 0 && data.drivers.length === 0 ? (
          <EmptyState inset={false} Icon={Heart} title="Nothing saved yet" body="Tap the heart on a stay, restaurant, dish, tour or guide to save it here." />
        ) : null}
        {kinds.map((k) => (
          <Box key={k} className="gap-2">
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
                      // The viewer fills its parent, so it needs a box of the photo's size.
                      <Box style={{ width: 60, height: 60 }}>
                        <PhotoViewer images={[{ url: imageUri(i.image) ?? i.image, alt: i.title }]}>
                          <Image source={{ uri: imageUri(i.image) ?? i.image }} style={{ width: 60, height: 60, borderRadius: 16 }} contentFit="cover" />
                        </PhotoViewer>
                      </Box>
                    ) : (
                      <IconTile {...NO_PHOTO[i.kind]} size={60} />
                    )}
                    <Box className="flex-1">
                      <Text weight="bold">{i.title}</Text>
                      <Text className="text-xs text-muted" numberOfLines={1}>
                        {i.subtitle}
                      </Text>
                      {i.price !== null ? (
                        <Text weight="semibold" className="text-sm">
                          {pesoExact(i.price)}
                        </Text>
                      ) : null}
                    </Box>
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
          </Box>
        ))}
        {data.drivers.length ? (
          <Box className="gap-2">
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
                <Box className="flex-1">
                  <Text weight="bold">{d.name}</Text>
                  <Text className="text-xs text-muted">{d.vehicle}</Text>
                </Box>
                <RatingPill value={d.rating} />
                <DriverHeart id={d.driverId} name={d.name} saved />
              </Card>
            ))}
          </Box>
        ) : null}
        <TopDrivers />
      </Box>
    </Screen>
  );
}

function DriverHeart({ id, name, saved }: { id: Id<'drivers'>; name: string; saved: boolean }) {
  const save = useMutation(api.touristDrivers.setFavorite);
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return (
    <GPressable
      accessibilityRole="button"
      accessibilityLabel={saved ? `Remove ${name} from favorites` : `Save ${name} to favorites`}
      disabled={busy}
      onPress={() => {
        setBusy(true);
        save({ driverId: id, favorite: !saved }).catch((e: unknown) => notify.error(errorMessage(e))).finally(() => setBusy(false));
      }}
      className="h-11 w-11 items-center justify-center rounded-full bg-pink/60 data-[active=true]:scale-75">
      <Heart size={20} color={colors.danger} fill={saved ? colors.danger : 'none'} />
    </GPressable>
  );
}

/** Top rated drivers not saved yet, as on the website's dashboard. */
function TopDrivers() {
  const data = useQuery(api.touristDrivers.dashboard, {});
  const saved = new Set(data?.favorites.map((d) => d.id));
  const others = data?.ranked.filter((d) => !saved.has(d.id)).slice(0, 5) ?? [];
  if (!others.length) return null;
  return (
    <Box className="gap-2">
      <Text weight="bold" className="px-1 text-xs uppercase tracking-wider text-muted">Top rated drivers</Text>
      {others.map((d, i) => (
        <Card key={d.id} index={i} className="flex-row items-center gap-3">
          {d.photoUrl ? <Image source={{ uri: d.photoUrl }} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="cover" /> : <Avatar name={d.name} size={44} />}
          <Box className="flex-1">
            <Text weight="bold">{d.name}</Text>
            <Text className="text-xs text-muted">{d.vehicleDescription}</Text>
          </Box>
          <RatingPill value={d.rating} />
          <DriverHeart id={d.id} name={d.name} saved={false} />
        </Card>
      ))}
    </Box>
  );
}
