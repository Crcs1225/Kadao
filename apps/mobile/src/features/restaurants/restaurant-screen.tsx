import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { MAX_DISH_QTY } from '@kadao/core';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Clock3, MapPin, Phone, Plus, ShoppingBag, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';
import { FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { FavoriteButton } from '@/components/favorite-button';
import {
  Card,
  Chip,
  ConfirmDialog,
  DetailScreen,
  EmptyState,
  enterStep,
  GlassPill,
  Header,
  Icon,
  InfoNote,
  LoadingState,
  MotionView,
  PhotoViewer,
  Screen,
  Stepper,
  Text,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUri } from '@/lib/photos';
import { useTenant } from '@/lib/session';
import { useListingView } from '@/lib/lead-tracking';
import { ListingContacts } from '@/features/listings/listing-contacts';
import { ListingInquiryForm } from '@/features/listings/listing-inquiry-form';
import { ShareButton } from '@/features/listings/share-button';

import { useCart } from './cart';
import { EventInquiryForm } from './event-screen';

/** A restaurant and its menu. Dishes go to the cart (cart-screen.tsx), which takes the order. */
export function RestaurantScreen({ restaurantId }: { restaurantId: string }) {
  const t = useT();
  const { tenantSlug, onDate } = useTenant();
  const r = useQuery(api.restaurants.get, { tenantSlug, restaurantId, onDate });
  const { cart, qty, set, conflicts } = useCart();
  const [tab, setTab] = useState<'order' | 'event'>('order');
  const [category, setCategory] = useState('All');
  const [pending, setPending] = useState<{ dishId: string; n: number } | null>(null);
  useListingView('restaurant', restaurantId);

  if (r === undefined)
    return (
      <Screen header={<Header title={t('Restaurant')} />}>
        <LoadingState label="Loading the menu…" />
      </Screen>
    );
  if (r === null)
    return (
      <Screen header={<Header title={t('Restaurant')} />}>
        <EmptyState Icon={UtensilsCrossed} title={t('This restaurant is not available.')} body="Pick another place from the list." />
      </Screen>
    );

  const photo = imageUri(r.photoUrl);
  const lines = r.menu.filter((d) => d.orderable && qty(r._id, d._id) > 0);
  const dishes = lines.reduce((n, d) => n + qty(r._id, d._id), 0);
  const total = lines.reduce((sum, d) => sum + d.price * qty(r._id, d._id), 0);
  const canOrder = r.methods.length > 0;
  // Event place only, or the customer picked the event tab.
  const showEvent = r.acceptsEvents && (tab === 'event' || !canOrder);
  const categories = ['All', ...Array.from(new Set(r.menu.map((d) => d.category)))];
  const shown = category === 'All' ? r.menu : r.menu.filter((d) => d.category === category);

  // A cart is for one restaurant: adding here first asks before replacing another restaurant's cart.
  const change = (dishId: string, n: number) => (conflicts(r._id) ? setPending({ dishId, n }) : set(r, dishId, n));

  const footer =
    !showEvent && dishes > 0 ? (
      <MotionView entering={FadeInDown.springify().damping(16)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('View cart ({n}) · {amount}', { n: dishes, amount: pesoExact(total) })}
          onPress={() => router.push('/tourist/cart')}
          className="min-h-14 flex-row items-center gap-3 rounded-input bg-primary px-4 shadow-cta active:opacity-90">
          <Box className="h-9 min-w-9 items-center justify-center rounded-full bg-white/20 px-2">
            <Text weight="extrabold" className="text-white">
              {dishes}
            </Text>
          </Box>
          <Icon as={ShoppingBag} size="md" className="text-white" />
          <Text weight="bold" className="flex-1 text-base text-white">
            View cart
          </Text>
          <Text weight="extrabold" className="text-base text-white">
            {pesoExact(total)}
          </Text>
        </Pressable>
      </MotionView>
    ) : undefined;

  return (
    <DetailScreen
      footer={footer}
      wrapHero={(hero) => (photo ? <PhotoViewer images={[{ url: photo, alt: r.name }]}>{hero}</PhotoViewer> : hero)}
      hero={{
        image: photo ?? null,
        Icon: UtensilsCrossed,
        gradient: 'ride',
        eyebrow: r.cuisine,
        title: r.name,
        right: <View className="flex-row gap-2"><ShareButton kind="restaurant" listingId={r._id} name={r.name} /><FavoriteButton kind="restaurant" targetId={r._id} label={r.name} /></View>,
        chips: (
          <>
            {r.trusted || r.verified ? (
              <GlassPill>
                <Text weight="bold" className="text-xs">{r.trusted ? t('Kadao Trusted') : t('Verified')}</Text>
              </GlassPill>
            ) : null}
            <GlassPill>
              <Icon as={MapPin} size="xs" className="text-primary" />
              <Text weight="semibold" numberOfLines={1} className="max-w-[220px] text-xs">
                {r.address}
              </Text>
            </GlassPill>
            <GlassPill>
              <Icon as={Clock3} size="xs" className="text-primary" />
              <Text weight="semibold" numberOfLines={1} className="max-w-[220px] text-xs">
                {r.openingHours}
              </Text>
            </GlassPill>
          </>
        ),
      }}
      tabs={
        r.acceptsEvents && canOrder ? (
          <Box className="flex-row rounded-full border border-line bg-white p-1 shadow-soft" accessibilityRole="tablist">
            {(['order', 'event'] as const).map((id) => (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: (id === 'event') === showEvent }}
                onPress={() => setTab(id)}
                className={cn('min-h-11 flex-1 items-center justify-center rounded-full', (id === 'event') === showEvent && 'bg-primary')}>
                <Text weight="bold" className={cn('text-sm', (id === 'event') === showEvent ? 'text-white' : 'text-muted')}>
                  {id === 'order' ? t('Order food') : t('Event place')}
                </Text>
              </Pressable>
            ))}
          </Box>
        ) : undefined
      }>
      <Box className="gap-4 px-6 pt-2">
        {r.description ? <Text className="text-sm text-muted">{r.description}</Text> : null}
        <ListingContacts kind="restaurant" listingId={r._id} name={r.name} contacts={r.contacts} />
        {r.freeListing ? <ListingInquiryForm kind="restaurant" listingId={r._id} name={r.name} /> : null}
        {r.phone && !r.contacts?.phone ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openURL(`tel:${r.phone!.replace(/\s/g, '')}`)}
            className="flex-row items-center gap-2 self-start rounded-full bg-white px-4 py-2 shadow-soft active:opacity-80">
            <Icon as={Phone} size="sm" className="text-primary" />
            <Text weight="semibold" className="text-sm text-primary">
              {t('Call {phone}', { phone: r.phone })}
            </Text>
          </Pressable>
        ) : null}

        {showEvent ? (
          <Card>
            {r.eventMaxDaysAhead != null ? (
              <EventInquiryForm restaurantId={r._id as Id<'restaurants'>} name={r.name} capacity={r.eventCapacity} maxDaysAhead={r.eventMaxDaysAhead} />
            ) : (
              <InfoNote>Event inquiry dates are unavailable.</InfoNote>
            )}
          </Card>
        ) : null}
        {!showEvent && !canOrder ? <InfoNote>{t('Not taking orders right now. You can still see the menu.')}</InfoNote> : null}
        {!showEvent && r.menu.length === 0 ? <Text className="text-sm text-muted">{t('No dishes listed yet.')}</Text> : null}

        {showEvent || r.menu.length === 0 ? null : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {categories.map((c) => (
                <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
              ))}
            </ScrollView>
            <Box className="flex-row flex-wrap justify-between gap-y-4">
              {shown.map((d, i) => {
                const n = qty(r._id, d._id);
                const dishPhoto = imageUri(d.photoUrl);
                const orderable = d.orderable && canOrder;
                return (
                  <MotionView key={d._id} entering={enterStep(Math.min(i, 6))} layout={LinearTransition.springify().damping(18)} className="w-[48%]">
                    <Box className="overflow-hidden rounded-card border border-line bg-white shadow-soft">
                      {dishPhoto ? (
                        <PhotoViewer images={[{ url: dishPhoto, alt: d.name }]}>
                          <Image source={{ uri: dishPhoto }} style={{ width: '100%', height: 120 }} contentFit="cover" />
                        </PhotoViewer>
                      ) : (
                        <Box className="h-[120px] items-center justify-center bg-pink/60">
                          <Icon as={UtensilsCrossed} size="xl" className="text-ink" />
                        </Box>
                      )}
                      <Box className="gap-1 p-3">
                        <Text weight="bold" numberOfLines={2} className="text-sm leading-5">
                          {d.name}
                        </Text>
                        {d.serves ? <Text className="text-[11px] text-muted">{t('good for {n}', { n: d.serves })}</Text> : null}
                        <Box className="mt-1 flex-row items-center justify-between">
                          <Text weight="extrabold" className="text-sm text-primary">
                            {pesoExact(d.price)}
                          </Text>
                          {!d.available ? (
                            <Text className="text-[11px] text-faint">{t('Not today')}</Text>
                          ) : orderable && n === 0 ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`${t('Add to cart')}: ${d.name}`}
                              onPress={() => change(d._id, 1)}
                              className="h-9 w-9 items-center justify-center rounded-full bg-primary shadow-cta active:scale-90">
                              <Icon as={Plus} size="sm" className="text-white" />
                            </Pressable>
                          ) : null}
                        </Box>
                        {orderable && n > 0 ? (
                          <MotionView entering={ZoomIn.springify().damping(14)} className="mt-1 items-center">
                            <Stepper value={n} onChange={(x) => change(d._id, x)} min={0} max={MAX_DISH_QTY} label={d.name} />
                          </MotionView>
                        ) : null}
                      </Box>
                    </Box>
                  </MotionView>
                );
              })}
            </Box>
          </>
        )}
      </Box>

      <ConfirmDialog
        open={pending !== null}
        title={t('Start a new cart?')}
        message={t('Your cart has dishes from {name}. A cart is for one restaurant.', { name: cart?.restaurantName ?? '' })}
        confirmLabel={t('Start new')}
        onConfirm={() => {
          if (pending) set(r, pending.dishId, pending.n);
          setPending(null);
        }}
        onClose={() => setPending(null)}
      />
    </DetailScreen>
  );
}
