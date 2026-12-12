import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { openAt, weekdayOf } from '@kadao/core';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CalendarClock, Clock3, MapPin, Plus, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { DateCalendarField } from '@/components/date-calendar';
import {
  Card,
  Chip,
  DetailScreen,
  EmptyState,
  enterStep,
  GlassPill,
  Header,
  Icon,
  InfoNote,
  Input,
  LoadingState,
  MotionView,
  PhotoViewer,
  Screen,
  SectionCard,
  Spinner,
  Stepper,
  Text,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { useTenant } from '@/lib/session';
import { manilaToday } from '@/lib/time';

import { EventInquiryForm } from './event-screen';
import { METHOD_LABEL } from './restaurants-screen';

type Method = keyof typeof METHOD_LABEL;
const DAY = 86_400_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Menu with a cart, then how and when: creates an unpaid order and opens its payment. */
export function RestaurantScreen({ restaurantId }: { restaurantId: string }) {
  const { tenantSlug, onDate } = useTenant();
  const r = useQuery(api.restaurants.get, { tenantSlug, restaurantId, onDate });
  const create = useKeyedMutation(api.restaurantOrders.create);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<Method | null>(null);
  const [days] = useState(() => Array.from({ length: 7 }, (_, i) => manilaToday(Date.now() + i * DAY)));
  const [selectedDate, setDate] = useState('');
  const [time, setTime] = useState('18:00');
  const [pax, setPax] = useState(2);
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'order' | 'event'>('order');
  const [category, setCategory] = useState('All');

  if (r === undefined)
    return (
      <Screen header={<Header title="Restaurant" />}>
        <LoadingState label="Loading the menu…" />
      </Screen>
    );
  if (r === null)
    return (
      <Screen header={<Header title="Restaurant" />}>
        <EmptyState Icon={UtensilsCrossed} title="This restaurant is not available" body="Pick another place from the list." />
      </Screen>
    );

  const isClosedDay = (day: string) => r.hours?.closedDays.includes(weekdayOf(day)) ?? false;
  const date = selectedDate || days.slice(1).find((day) => !isClosedDay(day)) || days.find((day) => !isClosedDay(day)) || '';
  const how = method ?? r.methods[0] ?? null;
  const lines = r.menu.filter((d) => (qty[d._id] ?? 0) > 0);
  const itemsTotal = lines.reduce((s, d) => s + d.price * (qty[d._id] ?? 0), 0);
  const deliveryFee = how === 'delivery' ? r.deliveryFee : 0;
  const closedThen = !!date && r.hours !== null && TIME.test(time) && !openAt(r.hours, date, time);
  const ready = !!date && how !== null && lines.length > 0 && TIME.test(time) && !closedThen && (how !== 'delivery' || address.trim().length >= 5);
  const change = (id: string, delta: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(20, (q[id] ?? 0) + delta)) }));

  async function order() {
    if (!ready || !how) return;
    setBusy(true);
    setError(null);
    try {
      const orderId = await create({
        restaurantId: r!._id as Id<'restaurants'>,
        date,
        time,
        note,
        fulfillment: how,
        pax: how === 'dine_in' ? pax : 1,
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
  const categories = ['All', ...Array.from(new Set(r.menu.map((d) => d.category)))];
  const shown = category === 'All' ? r.menu : r.menu.filter((d) => d.category === category);
  const count = lines.reduce((n, d) => n + (qty[d._id] ?? 0), 0);
  const canOrder = r.methods.length > 0;

  const footer =
    !showEvent && canOrder && lines.length > 0 ? (
      <MotionView entering={FadeInDown.springify().damping(16)} className="gap-2">
        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
        {closedThen ? <InfoNote tone="warning">{`Closed then. Open ${r.openingHours}.`}</InfoNote> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Order ${count} items for ${pesoExact(itemsTotal + deliveryFee)}`}
          disabled={!ready || busy}
          onPress={() => void order()}
          className={cn(
            'min-h-14 flex-row items-center gap-3 rounded-input bg-primary px-4 shadow-cta data-[active=true]:scale-[0.98]',
            (!ready || busy) && 'opacity-50',
          )}>
          <View className="h-9 min-w-9 items-center justify-center rounded-full bg-white/20 px-2">
            <Text weight="extrabold" className="text-white">
              {count}
            </Text>
          </View>
          <Text weight="bold" className="flex-1 text-base text-white">
            {busy ? 'Placing order…' : 'Review order'}
          </Text>
          {busy ? (
            <Spinner tone="white" />
          ) : (
            <Text weight="extrabold" className="text-base text-white">
              {pesoExact(itemsTotal + deliveryFee)}
            </Text>
          )}
        </Pressable>
      </MotionView>
    ) : undefined;

  return (
    <DetailScreen
      footer={footer}
      wrapHero={(hero) => (r.photoUrl ? <PhotoViewer images={[{ url: r.photoUrl, alt: r.name }]}>{hero}</PhotoViewer> : hero)}
      hero={{
        image: r.photoUrl ?? null,
        Icon: UtensilsCrossed,
        gradient: 'ride',
        eyebrow: r.cuisine,
        title: r.name,
        chips: (
          <>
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
          <View className="flex-row rounded-full border border-line bg-white p-1 shadow-soft" accessibilityRole="tablist">
            {(['order', 'event'] as const).map((t) => (
              <Pressable
                key={t}
                accessibilityRole="tab"
                accessibilityState={{ selected: (t === 'event') === showEvent }}
                onPress={() => setTab(t)}
                className={cn('min-h-11 flex-1 items-center justify-center rounded-full', (t === 'event') === showEvent && 'bg-primary')}>
                <Text weight="bold" className={cn('text-sm', (t === 'event') === showEvent ? 'text-white' : 'text-muted')}>
                  {t === 'order' ? 'Meal pre-order' : 'Event place'}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : undefined
      }>
      <View className="gap-4 px-6 pt-2">
        {showEvent ? (
          <Card>
            {r.eventMaxDaysAhead != null ? (
              <EventInquiryForm restaurantId={r._id as Id<'restaurants'>} name={r.name} capacity={r.eventCapacity} maxDaysAhead={r.eventMaxDaysAhead} />
            ) : <InfoNote>Event inquiry dates are unavailable.</InfoNote>}
          </Card>
        ) : null}
        {!showEvent && !canOrder ? <InfoNote>Not taking pre-orders right now. You can still see the menu.</InfoNote> : null}

        {showEvent ? null : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {categories.map((c) => (
                <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
              ))}
            </ScrollView>
            <View className="flex-row flex-wrap justify-between gap-y-4">
              {shown.map((d, i) => (
                <MotionView key={d._id} entering={enterStep(Math.min(i, 6))} layout={LinearTransition.springify().damping(18)} className="w-[48%]">
                  <View className="overflow-hidden rounded-card border border-line bg-white shadow-soft">
                    {d.photoUrl ? (
                      <PhotoViewer images={[{ url: d.photoUrl, alt: d.name }]}>
                        <Image source={{ uri: d.photoUrl }} style={{ width: '100%', height: 120 }} contentFit="cover" />
                      </PhotoViewer>
                    ) : (
                      <View className="h-[120px] items-center justify-center bg-pink/60">
                        <Icon as={UtensilsCrossed} size="xl" className="text-ink" />
                      </View>
                    )}
                    <View className="gap-1 p-3">
                      <Text weight="bold" numberOfLines={2} className="text-sm leading-5">
                        {d.name}
                      </Text>
                      {d.serves ? <Text className="text-[11px] text-muted">{`Good for ${d.serves}`}</Text> : null}
                      <View className="mt-1 flex-row items-center justify-between">
                        <Text weight="extrabold" className="text-sm text-primary">
                          {pesoExact(d.price)}
                        </Text>
                        {d.orderable && canOrder ? (
                          (qty[d._id] ?? 0) === 0 ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Add ${d.name}`}
                              onPress={() => change(d._id, 1)}
                              className="h-9 w-9 items-center justify-center rounded-full bg-primary shadow-cta data-[active=true]:scale-90">
                              <Icon as={Plus} size="sm" className="text-white" />
                            </Pressable>
                          ) : null
                        ) : (
                          <Text className="text-[11px] text-faint">{d.available ? '' : 'Not today'}</Text>
                        )}
                      </View>
                      {d.orderable && canOrder && (qty[d._id] ?? 0) > 0 ? (
                        <MotionView entering={ZoomIn.springify().damping(14)} className="mt-1 items-center">
                          <Stepper value={qty[d._id] ?? 0} onChange={(n) => change(d._id, n - (qty[d._id] ?? 0))} min={0} max={20} label={d.name} />
                        </MotionView>
                      ) : null}
                    </View>
                  </View>
                </MotionView>
              ))}
            </View>
          </>
        )}

        {!showEvent && canOrder && lines.length > 0 ? (
          <SectionCard Icon={CalendarClock} title="How and when" tone="accent">
            <View className="flex-row flex-wrap gap-2">
              {r.methods.map((m) => (
                <Chip key={m} label={METHOD_LABEL[m]} selected={how === m} onPress={() => setMethod(m)} />
              ))}
            </View>
            <DateCalendarField
              date={date}
              firstDate={days[0]!}
              lastDate={days[days.length - 1]!}
              isDateDisabled={isClosedDay}
              onSelect={setDate}
            />
            <Input placeholder="Time (24h), e.g. 18:30" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" accessibilityLabel="Time" />
            {how === 'dine_in' ? (
              <View className="flex-row items-center justify-between">
                <Text weight="semibold">People</Text>
                <Stepper value={pax} onChange={setPax} min={1} max={30} label="people" />
              </View>
            ) : null}
            {how === 'delivery' ? (
              <>
                <Input
                  placeholder="Delivery address (resort or building, street)"
                  value={address}
                  onChangeText={setAddress}
                  maxLength={200}
                  accessibilityLabel="Delivery address"
                />
                {r.deliveryArea ? <Text className="text-xs text-muted">{`Delivers to: ${r.deliveryArea}. Fee ${pesoExact(r.deliveryFee)}.`}</Text> : null}
              </>
            ) : null}
            <Input placeholder="Note for the restaurant (optional)" value={note} onChangeText={setNote} maxLength={300} accessibilityLabel="Note" />
            <InfoNote>{"Kadao's booking fee is added at payment. Cancel for a full refund until the kitchen starts cooking."}</InfoNote>
          </SectionCard>
        ) : null}
      </View>
    </DetailScreen>
  );
}
