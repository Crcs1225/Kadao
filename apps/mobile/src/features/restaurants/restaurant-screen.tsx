import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { openAt, weekdayOf } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Clock3, MapPin, Minus, Phone, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

import { FavoriteButton } from '@/components/favorite-button';

import { Button, Card, Chip, EmptyState, Header, Input, Label, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { useTenant } from '@/lib/session';
import { manilaToday } from '@/lib/time';
import { imageUri } from '@/lib/photos';

import { EventInquiryForm } from './event-screen';
import { METHOD_LABEL } from './restaurants-screen';

type Method = keyof typeof METHOD_LABEL;
const DAY = 86_400_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Menu with a cart, then how and when: creates an unpaid order and opens its payment. */
export function RestaurantScreen({ restaurantId }: { restaurantId: string }) {
  const { tenantSlug } = useTenant();
  const r = useQuery(api.restaurants.get, { tenantSlug, restaurantId });
  const create = useKeyedMutation(api.restaurantOrders.create);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<Method | null>(null);
  const [days] = useState(() => Array.from({ length: 7 }, (_, i) => manilaToday(Date.now() + i * DAY)));
  const [date, setDate] = useState(days[1]!);
  const [time, setTime] = useState('18:00');
  const [pax, setPax] = useState(2);
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'order' | 'event'>('order');

  if (r === undefined) return <Screen header={<Header title="Restaurant" />}><ActivityIndicator className="mt-10" color={colors.primary} /></Screen>;
  if (r === null) return <Screen header={<Header title="Restaurant" />}><EmptyState title="This restaurant is not available." /></Screen>;

  const how = method ?? r.methods[0] ?? null;
  const lines = r.menu.filter((d) => (qty[d._id] ?? 0) > 0);
  const itemsTotal = lines.reduce((s, d) => s + d.price * (qty[d._id] ?? 0), 0);
  const deliveryFee = how === 'delivery' ? r.deliveryFee : 0;
  const closedThen = r.hours !== null && TIME.test(time) && !openAt(r.hours, date, time);
  const ready = how !== null && lines.length > 0 && TIME.test(time) && !closedThen && (how !== 'delivery' || address.trim().length >= 5);
  const change = (id: string, delta: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(20, (q[id] ?? 0) + delta)) }));

  async function order() {
    if (!ready || !how) return;
    setBusy(true);
    setError(null);
    try {
      const orderId = await create({
        restaurantId: r!._id as Id<'restaurants'>, date, time, note, fulfillment: how, pax: how === 'dine_in' ? pax : 1,
        ...(how === 'delivery' ? { deliveryAddress: address } : {}),
        items: lines.map((d) => ({ menuItemId: d._id as Id<'menuItems'>, qty: qty[d._id]! })),
      });
      setQty({});
      router.replace({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // Event place only, or the customer picked the event tab.
  const showEvent = r.acceptsEvents && (tab === 'event' || r.methods.length === 0);
  const footer = !showEvent && r.methods.length > 0 && lines.length > 0 ? (
    <View className="gap-2">
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      {closedThen ? <Text className="text-sm text-danger">Closed then. Open {r.openingHours}.</Text> : null}
      <Button title={`Order · ${pesoExact(itemsTotal + deliveryFee)}`} loading={busy} disabled={!ready} onPress={() => void order()} />
    </View>
  ) : undefined;

  return (
    <Screen header={<Header title={r.name} right={<FavoriteButton kind="restaurant" targetId={r._id} label={r.name} />} />} footer={footer}>
      <View className="gap-4 px-6">
        {r.photoUrl ? <Image source={{ uri: imageUri(r.photoUrl)! }} style={{ width: '100%', height: 180, borderRadius: 24 }} contentFit="cover" /> : null}
        <Card className="gap-2">
          <Text weight="semibold" className="text-sm text-primary">{r.cuisine}</Text>
          {r.description ? <Text className="text-sm text-muted">{r.description}</Text> : null}
          <View className="flex-row items-center gap-2"><MapPin size={14} color={colors.muted} /><Text className="flex-1 text-sm">{r.address}</Text></View>
          <View className="flex-row items-center gap-2"><Clock3 size={14} color={colors.muted} /><Text className="flex-1 text-sm">{r.openingHours}</Text></View>
          {r.phone ? (
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${r.phone!.replace(/\s/g, '')}`)} className="flex-row items-center gap-2 active:opacity-70">
              <Phone size={14} color={colors.primary} /><Text weight="semibold" className="text-sm text-primary">Call {r.phone}</Text>
            </Pressable>
          ) : null}
        </Card>
        {r.acceptsEvents && r.methods.length > 0 ? (
          <View className="flex-row gap-2">
            <Chip label="Meal pre-order" selected={!showEvent} onPress={() => setTab('order')} />
            <Chip label="Event place" selected={showEvent} onPress={() => setTab('event')} />
          </View>
        ) : null}
        {showEvent ? <EventInquiryForm restaurantId={r._id as Id<'restaurants'>} name={r.name} capacity={r.eventCapacity} /> : null}
        {!showEvent && r.methods.length === 0 ? <Card><Text className="text-sm text-muted">Not taking pre-orders right now. You can still see the menu.</Text></Card> : null}

        {showEvent ? null : <Label>Menu</Label>}
        {!showEvent && r.menu.length === 0 ? <Text className="text-sm text-muted">No dishes listed yet.</Text> : null}
        {(showEvent ? [] : r.menu).map((d, i, all) => (
          <View key={d._id} className="gap-2">
            {i === 0 || all[i - 1]!.category !== d.category ? <Text weight="bold" className={i === 0 ? 'text-base' : 'mt-3 text-base'}>{d.category}</Text> : null}
            <Card className="flex-row items-center gap-3">
              {d.photoUrl ? <Image source={{ uri: imageUri(d.photoUrl)! }} style={{ width: 56, height: 56, borderRadius: 12 }} contentFit="cover" /> : null}
              <View className="flex-1">
                <Text weight="bold">{d.name}</Text>
                {d.description ? <Text className="text-xs text-muted" numberOfLines={2}>{d.description}</Text> : null}
                <Text weight="semibold" className="mt-1 text-sm">{pesoExact(d.price)}{d.serves ? ` · good for ${d.serves}` : ''}</Text>
              </View>
              {d.orderable && r.methods.length > 0 ? (
                <View className="flex-row items-center gap-2">
                  <Pressable accessibilityLabel={`One less ${d.name}`} onPress={() => change(d._id, -1)} className="h-9 w-9 items-center justify-center rounded-full border border-line bg-white"><Minus size={16} color={colors.ink} /></Pressable>
                  <Text weight="bold" className="w-5 text-center">{qty[d._id] ?? 0}</Text>
                  <Pressable accessibilityLabel={`One more ${d.name}`} onPress={() => change(d._id, 1)} className="h-9 w-9 items-center justify-center rounded-full bg-primary"><Plus size={16} color={colors.white} /></Pressable>
                </View>
              ) : <Text className="text-xs text-faint">{d.available ? '' : 'Not today'}</Text>}
            </Card>
          </View>
        ))}

        {!showEvent && r.methods.length > 0 && lines.length > 0 ? (
          <View className="gap-3">
            <Label>How and when</Label>
            <View className="flex-row flex-wrap gap-2">{r.methods.map((m) => <Chip key={m} label={METHOD_LABEL[m]} selected={how === m} onPress={() => setMethod(m)} />)}</View>
            <View className="flex-row flex-wrap gap-2">
              {days.map((d) => {
                const closed = r.hours?.closedDays.includes(weekdayOf(d));
                return <Chip key={d} label={`${d.slice(5)}${closed ? ' (closed)' : ''}`} selected={date === d} onPress={() => setDate(d)} />;
              })}
            </View>
            <Input placeholder="Time (24h), e.g. 18:30" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" accessibilityLabel="Time" />
            {how === 'dine_in' ? (
              <View className="flex-row items-center gap-3">
                <Text weight="semibold">People</Text>
                <Pressable accessibilityLabel="Fewer people" onPress={() => setPax((p) => Math.max(1, p - 1))} className="h-9 w-9 items-center justify-center rounded-full border border-line bg-white"><Minus size={16} color={colors.ink} /></Pressable>
                <Text weight="bold">{pax}</Text>
                <Pressable accessibilityLabel="More people" onPress={() => setPax((p) => Math.min(30, p + 1))} className="h-9 w-9 items-center justify-center rounded-full border border-line bg-white"><Plus size={16} color={colors.ink} /></Pressable>
              </View>
            ) : null}
            {how === 'delivery' ? (
              <>
                <Input placeholder="Delivery address (resort or building, street)" value={address} onChangeText={setAddress} maxLength={200} accessibilityLabel="Delivery address" />
                {r.deliveryArea ? <Text className="text-xs text-muted">Delivers to: {r.deliveryArea}. Fee {pesoExact(r.deliveryFee)}.</Text> : null}
              </>
            ) : null}
            <Input placeholder="Note for the restaurant (optional)" value={note} onChangeText={setNote} maxLength={300} accessibilityLabel="Note" />
            <Text className="text-xs text-muted">{"Kadao's booking fee is added at payment. Cancel for a full refund until the kitchen starts cooking."}</Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
