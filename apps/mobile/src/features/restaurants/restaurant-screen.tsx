import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { MAX_DISH_QTY } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Clock3, MapPin, Phone, Plus, ShoppingBag, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';

import { FavoriteButton } from '@/components/favorite-button';
import { Button, Card, Chip, EmptyState, Header, Loading, Photo, Screen, Stepper, Text, TextButton } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUri } from '@/lib/photos';
import { useTenant } from '@/lib/session';

import { useCart } from './cart';
import { EventInquiryForm } from './event-screen';

/** A restaurant and its menu. Dishes go to the cart (cart-screen.tsx), which takes the order. */
export function RestaurantScreen({ restaurantId }: { restaurantId: string }) {
  const t = useT();
  const { tenantSlug } = useTenant();
  const r = useQuery(api.restaurants.get, { tenantSlug, restaurantId });
  const { cart, qty, set, conflicts } = useCart();
  const [tab, setTab] = useState<'order' | 'event'>('order');

  if (r === undefined) return <Screen header={<Header title={t('Restaurant')} />}><Loading /></Screen>;
  if (r === null) return <Screen header={<Header title={t('Restaurant')} />}><EmptyState title={t('This restaurant is not available.')} /></Screen>;

  const lines = r.menu.filter((d) => d.orderable && qty(r._id, d._id) > 0);
  const dishes = lines.reduce((n, d) => n + qty(r._id, d._id), 0);
  const total = lines.reduce((sum, d) => sum + d.price * qty(r._id, d._id), 0);
  // Event place only, or the customer picked the event tab.
  const showEvent = r.acceptsEvents && (tab === 'event' || r.methods.length === 0);

  const change = (dishId: string, n: number) => {
    if (!conflicts(r._id)) return set(r, dishId, n);
    Alert.alert(t('Start a new cart?'), t('Your cart has dishes from {name}. A cart is for one restaurant.', { name: cart!.restaurantName }), [
      { text: t('Keep my cart'), style: 'cancel' },
      { text: t('Start new'), style: 'destructive', onPress: () => set(r, dishId, n) },
    ]);
  };

  return (
    <Screen
      header={<Header title={r.name} right={<FavoriteButton kind="restaurant" targetId={r._id} label={r.name} />} />}
      footer={!showEvent && dishes > 0 ? <Button title={t('View cart ({n}) · {amount}', { n: dishes, amount: pesoExact(total) })} icon={<ShoppingBag size={18} color={colors.white} />} onPress={() => router.push('/tourist/cart')} /> : undefined}>
      <View className="gap-4 px-6">
        <Photo uri={imageUri(r.photoUrl)} Icon={UtensilsCrossed} tone="warning" height={190} radius={28} label={r.name} />
        <Card className="gap-2">
          <Text weight="semibold" className="text-sm text-primary">{r.cuisine}</Text>
          {r.description ? <Text className="text-sm text-muted">{r.description}</Text> : null}
          <View className="flex-row items-center gap-2"><MapPin size={16} color={colors.primary} /><Text className="flex-1 text-sm">{r.address}</Text></View>
          <View className="flex-row items-center gap-2"><Clock3 size={16} color={colors.success} /><Text className="flex-1 text-sm">{r.openingHours}</Text></View>
          {r.phone ? <View className="flex-row"><TextButton title={t('Call {phone}', { phone: r.phone })} icon={<Phone size={16} color={colors.primary} />} onPress={() => void Linking.openURL(`tel:${r.phone!.replace(/\s/g, '')}`)} /></View> : null}
        </Card>
        {r.acceptsEvents && r.methods.length > 0 ? (
          <View className="flex-row gap-2">
            <Chip label={t('Order food')} selected={!showEvent} onPress={() => setTab('order')} />
            <Chip label={t('Event place')} selected={showEvent} onPress={() => setTab('event')} />
          </View>
        ) : null}
        {showEvent ? <EventInquiryForm restaurantId={r._id as Id<'restaurants'>} name={r.name} capacity={r.eventCapacity} /> : null}
        {!showEvent && r.methods.length === 0 ? <Card><Text className="text-sm text-muted">{t('Not taking orders right now. You can still see the menu.')}</Text></Card> : null}
        {!showEvent && r.menu.length === 0 ? <Text className="text-sm text-muted">{t('No dishes listed yet.')}</Text> : null}

        {(showEvent ? [] : r.menu).map((d, i, all) => {
          const n = qty(r._id, d._id);
          return (
            <View key={d._id} className="gap-3">
              {i === 0 || all[i - 1]!.category !== d.category ? <Text weight="extrabold" accessibilityRole="header" className="mt-2 text-lg">{d.category}</Text> : null}
              <Card className="gap-3 p-3">
                <View className="flex-row gap-3">
                  <Photo uri={imageUri(d.photoUrl)} Icon={UtensilsCrossed} tone="warning" width={84} height={84} radius={18} />
                  <View className="flex-1 justify-center">
                    <Text weight="bold">{d.name}</Text>
                    {d.description ? <Text className="text-xs text-muted" numberOfLines={2}>{d.description}</Text> : null}
                    <Text weight="extrabold" className="mt-1 text-primary">{pesoExact(d.price)}{d.serves ? <Text className="text-xs text-muted"> · {t('good for {n}', { n: d.serves })}</Text> : null}</Text>
                  </View>
                </View>
                {!d.available ? <Text className="text-right text-xs text-muted">{t('Not today')}</Text>
                  : !d.orderable || r.methods.length === 0 ? null
                    : n > 0 ? <View className="flex-row justify-end"><Stepper label={d.name} value={n} max={MAX_DISH_QTY} trash onChange={(x) => change(d._id, x)} /></View>
                      : <Button title={t('Add to cart')} variant="soft" icon={<Plus size={16} color={colors.primary} />} accessibilityLabel={`${t('Add to cart')}: ${d.name}`} onPress={() => change(d._id, 1)} />}
              </Card>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
