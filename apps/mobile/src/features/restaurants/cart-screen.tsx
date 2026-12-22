import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { MAX_DISH_QTY, openAt, weekdayOf } from '@kadao/core';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Plus, ShoppingBag, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';
import { Alert } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { DateCalendarField } from '@/components/date-calendar';
import { TimeField } from '@/components/time-field';
import { Button, Card, Chip, EmptyState, ErrorText, Header, Input, Label, Loading, Photo, Screen, Stepper, Text, TextButton } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { imageUri } from '@/lib/photos';
import { useTenant } from '@/lib/session';
import { manilaToday } from '@/lib/time';
import { colors } from '@kadao/ui';

import { useCart } from './cart';
import { METHOD_LABEL } from './restaurants-screen';

type Method = keyof typeof METHOD_LABEL;
const DAY = 86_400_000;

/** The food cart: change the dishes, choose how and when, then pay. Creates an unpaid order and opens its payment. */
export function CartScreen() {
  const t = useT();
  const { cart, count } = useCart();
  if (!cart || count === 0) {
    return (
      <Screen header={<Header title={t('Your cart')} />}>
        <EmptyState Icon={ShoppingBag} title={t('Your cart is empty')} body={t("Add dishes from a restaurant's menu to order ahead.")} action={t('Find food')} onAction={() => router.replace('/tourist/restaurants')} />
      </Screen>
    );
  }
  return <FilledCart key={cart.restaurantId} restaurantId={cart.restaurantId} restaurantName={cart.restaurantName} />;
}

function FilledCart({ restaurantId, restaurantName }: { restaurantId: string; restaurantName: string }) {
  const t = useT();
  const { tenantSlug } = useTenant();
  const r = useQuery(api.restaurants.get, { tenantSlug, restaurantId });
  const create = useKeyedMutation(api.restaurantOrders.create);
  const { cart, qty, set, clear } = useCart();
  const [method, setMethod] = useState<Method | null>(null);
  const [days] = useState(() => Array.from({ length: 7 }, (_, i) => manilaToday(Date.now() + i * DAY)));
  const [pickedDate, setDate] = useState<string | null>(null);
  const [time, setTime] = useState('18:00');
  const [pax, setPax] = useState(2);
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const header = <Header title={t('Your cart')} />;
  if (r === undefined) return <Screen header={header}><Loading /></Screen>;
  if (r === null || r.methods.length === 0) {
    return (
      <Screen header={header}>
        <EmptyState Icon={UtensilsCrossed} title={t('{name} is not taking orders now', { name: restaurantName })} action={t('Clear cart')} onAction={clear} />
      </Screen>
    );
  }

  const lines = r.menu.filter((d) => d.orderable && qty(r._id, d._id) > 0);
  const gone = Object.keys(cart?.lines ?? {}).filter((id) => !lines.some((d) => d._id === id)).length;
  const closedOn = (day: string) => r.hours?.closedDays.includes(weekdayOf(day)) ?? false;
  const date = pickedDate ?? days.slice(1).find((d) => !closedOn(d)) ?? days[1]!;
  const how = method && r.methods.includes(method) ? method : r.methods[0]!;
  const itemsTotal = lines.reduce((sum, d) => sum + d.price * qty(r._id, d._id), 0);
  const deliveryFee = how === 'delivery' ? r.deliveryFee : 0;
  const closedThen = r.hours !== null && !openAt(r.hours, date, time);
  const missing = lines.length === 0 ? t('Add a dish to order.')
    : closedThen ? t('Closed then. Open {hours}.', { hours: r.openingHours })
      : how === 'delivery' && address.trim().length < 5 ? t('Enter the delivery address.') : null;

  async function order() {
    if (missing || busy) return;
    setBusy(true);
    setError(null);
    try {
      const orderId = await create({
        restaurantId: r!._id as Id<'restaurants'>, date, time, note, fulfillment: how, pax: how === 'dine_in' ? pax : 1,
        ...(how === 'delivery' ? { deliveryAddress: address } : {}),
        items: lines.map((d) => ({ menuItemId: d._id as Id<'menuItems'>, qty: qty(r!._id, d._id) })),
      });
      router.replace({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId } });
      clear();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen
      header={header}
      footer={
        <Box className="gap-3">
          <ErrorText>{error}</ErrorText>
          {missing ? <Text className="text-center text-sm text-muted">{missing}</Text> : null}
          <Button title={t('Continue · {amount}', { amount: pesoExact(itemsTotal + deliveryFee) })} loading={busy} disabled={missing !== null} onPress={() => void order()} />
        </Box>
      }>
      <Box className="gap-6 px-6">
        <Card className="gap-4">
          <Text weight="bold" className="text-lg">{r.name}</Text>
          {gone ? <Text className="rounded-2xl bg-warning-soft p-3 text-sm">{t('Some dishes are no longer available and will not be ordered.')}</Text> : null}
          {lines.map((d) => (
            <Box key={d._id} className="flex-row items-center gap-4">
              <Photo uri={imageUri(d.photoUrl)} Icon={UtensilsCrossed} tone="warning" width={72} height={72} radius={16} />
              <Box className="min-w-0 flex-1 gap-1">
                <Text weight="bold" numberOfLines={2}>{d.name}</Text>
                {/* Under the name: beside it, the buttons left no room for either. */}
                <Box className="flex-row flex-wrap items-center justify-between gap-2">
                  <Text weight="semibold" numberOfLines={1} className="text-sm text-muted">{pesoExact(d.price * qty(r._id, d._id))}</Text>
                  <Stepper label={d.name} value={qty(r._id, d._id)} max={MAX_DISH_QTY} trash onChange={(n) => set(r, d._id, n)} />
                </Box>
              </Box>
            </Box>
          ))}
          <Box className="flex-row justify-between border-t border-line pt-2">
            <TextButton title={t('Add more')} icon={<Plus size={16} color={colors.primary} />} onPress={() => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } })} />
            <TextButton title={t('Clear cart')} tone="danger" onPress={() => Alert.alert(t('Remove every dish?'), undefined, [{ text: t('Keep'), style: 'cancel' }, { text: t('Clear cart'), style: 'destructive', onPress: clear }])} />
          </Box>
        </Card>

        <Card className="gap-3">
          <Label>{t('How do you want it?')}</Label>
          <Box className="flex-row flex-wrap gap-2">{r.methods.map((m) => <Chip key={m} label={t(METHOD_LABEL[m])} selected={how === m} onPress={() => setMethod(m)} />)}</Box>
          {how === 'dine_in' ? (
            <Box className="flex-row items-center justify-between rounded-field bg-cream px-4 py-2">
              <Text weight="semibold">{t('People')}</Text>
              <Stepper label={t('People')} value={pax} min={1} max={30} onChange={setPax} />
            </Box>
          ) : null}
          {how === 'delivery' ? (
            <>
              <Input placeholder={t('Delivery address (resort or building, street)')} value={address} onChangeText={setAddress} maxLength={200} accessibilityLabel={t('Delivery address (resort or building, street)')} />
              {r.deliveryArea ? <Text className="text-xs text-muted">{t('Delivers to: {area}. Fee {amount}.', { area: r.deliveryArea, amount: pesoExact(r.deliveryFee) })}</Text> : null}
            </>
          ) : null}
        </Card>

        <Card className="gap-3">
          <DateCalendarField label={t('Day')} date={date} firstDate={days[0]!} lastDate={days[days.length - 1]!} isDateDisabled={closedOn} onSelect={setDate} />
          <TimeField label={t('Time')} value={time} onSelect={setTime} />
          {r.openingHours ? <Text className="text-xs text-muted">{t('Open {hours}', { hours: r.openingHours })}</Text> : null}
        </Card>

        <Input placeholder={t('Note for the restaurant (optional)')} value={note} onChangeText={setNote} maxLength={300} multiline accessibilityLabel={t('Note for the restaurant (optional)')} />
        <Text className="text-xs text-muted">{t("Kadao's booking fee is added at payment. Cancel for a full refund until the kitchen starts cooking.")}</Text>
      </Box>
    </Screen>
  );
}
