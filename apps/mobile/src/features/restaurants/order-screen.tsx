import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Linking, ActivityIndicator, View } from 'react-native';
import { useState } from 'react';

import { Badge, Button, Card, Chip, Header, Label, Screen, Text } from '@/components/ui';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';

import { OrderClaim } from './order-claim';
import { METHOD_LABEL } from './restaurants-screen';
import { ChatButton } from '@/features/chat/chat-button';

const STATUS: Record<string, string> = {
  pending_payment: 'Waiting for payment', requested: 'Waiting for the restaurant', confirmed: 'Accepted', preparing: 'Preparing',
  cooking: 'Cooking', ready: 'Ready', out_for_delivery: 'On the way', served: 'Done', no_show: 'Not picked up',
  declined: 'Declined', expired: 'Not answered', cancelled: 'Cancelled',
};
type PayMethod = 'gcash' | 'maya' | 'card';

/** One pre-order: pay it, follow the kitchen phases, cancel while allowed, call the restaurant. */
export function OrderScreen({ orderId }: { orderId: Id<'restaurantOrders'> }) {
  const o = useQuery(api.restaurantOrders.get, { orderId });
  const pay = useKeyedMutation(api.restaurantOrders.pay);
  const credit = useQuery(api.bookings.creditBalance, {}) ?? 0;
  const cancel = useMutation(api.restaurantOrders.cancel);
  const [method, setMethod] = useState<PayMethod>('gcash');
  const payOptions = usePayOptions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (o === undefined) return <Screen header={<Header title="Order" />}><ActivityIndicator className="mt-10" color={colors.primary} /></Screen>;

  // Credit is used first, on Kadao's fee only (never on the meal).
  const creditApplied = o ? Math.min(credit, o.quote.bookingFee) : 0;
  const dueNow = o ? o.quote.total - creditApplied : 0;
  const mode = payMode(payOptions, dueNow);
  const usesCredit = o ? creditNote(credit, creditApplied, "Kadao's booking fee (credit never pays the meal)") : null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const phaseIndex = o.phases.indexOf(o.status);

  return (
    <Screen header={<Header title={`Order ${o.code}`} />}>
      <View className="gap-4 px-6">
        <Card className="gap-2">
          <View className="flex-row items-center justify-between">
            <Text weight="bold" className="text-base">{o.restaurant.name}</Text>
            <Badge label={STATUS[o.status] ?? o.status} tone={['declined', 'expired', 'cancelled', 'no_show'].includes(o.status) ? 'danger' : o.status === 'served' ? 'success' : 'primary'} />
          </View>
          <Text className="text-sm text-muted">{METHOD_LABEL[o.fulfillment]} · {o.date} at {o.time}{o.fulfillment === 'dine_in' ? ` · ${o.pax} pax` : ''}</Text>
          {o.deliveryAddress ? <Text className="text-sm text-muted">Deliver to {o.deliveryAddress}</Text> : null}
          {o.declineReason ? <Text className="text-sm text-ink">Reason: {o.declineReason}</Text> : null}
        </Card>

        {phaseIndex >= 0 ? (
          <Card className="gap-2">
            <Label>Progress</Label>
            {o.phases.map((p, i) => (
              <Text key={p} weight={i === phaseIndex ? 'bold' : 'regular'} className={i <= phaseIndex ? 'text-ink' : 'text-faint'}>{i <= phaseIndex ? '● ' : '○ '}{STATUS[p] ?? p}</Text>
            ))}
            {o.rider && o.status === 'out_for_delivery' ? <Text className="text-sm text-muted">Rider: {o.rider.name} · {o.rider.vehicle} {o.rider.plate}. See Live map.</Text> : null}
          </Card>
        ) : null}

        <Card className="gap-1">
          {o.items.map((i) => (
            <View key={i.name} className="flex-row justify-between"><Text className="flex-1">{i.qty} × {i.name}</Text><Text>{pesoExact(i.price * i.qty)}</Text></View>
          ))}
          {o.quote.deliveryFee ? <View className="flex-row justify-between"><Text>Delivery fee</Text><Text>{pesoExact(o.quote.deliveryFee)}</Text></View> : null}
          <View className="flex-row justify-between"><Text>Kadao booking fee</Text><Text>{pesoExact(o.quote.bookingFee)}</Text></View>
          <View className="mt-1 flex-row justify-between border-t border-line pt-2"><Text weight="bold">Total</Text><Text weight="bold">{pesoExact(o.quote.total)}</Text></View>
          {o.payment ? <Text className="mt-1 text-xs text-muted">Paid by {o.payment.method.toUpperCase()} · {o.payment.reference}{o.payment.refunded ? ` · ${pesoExact(o.payment.refunded)} refunded` : ''}</Text> : null}
        </Card>

        {error ? <Text className="text-sm text-danger">{error}</Text> : null}
        {o.status === 'pending_payment' ? (
          <View className="gap-3">
            {usesCredit ? <Card className="bg-cream"><Text weight="bold" className="text-sm">{usesCredit}</Text></Card> : null}
            {mode === 'qr' ? <QrPay subject={{ kind: 'restaurantOrder', id: orderId }} amount={dueNow} /> : (
              <>
                {mode === 'demo' ? (
                  <>
                    <Label>Pay with</Label>
                    <View className="flex-row gap-2">
                      {(['gcash', 'maya', 'card'] as const).map((m) => <Chip key={m} label={m === 'gcash' ? 'GCash' : m === 'maya' ? 'Maya' : 'Card'} selected={method === m} onPress={() => setMethod(m)} />)}
                    </View>
                    <Text className="text-xs text-muted">Demo checkout: no real money moves.</Text>
                  </>
                ) : null}
                {mode === 'unavailable' ? <Text className="text-sm text-danger">Online payments are currently unavailable.</Text> : null}
                <Button title={mode === 'unavailable' ? 'Payment unavailable' : dueNow === 0 ? 'Confirm with credit' : `Pay ${pesoExact(dueNow)}`} loading={busy || mode === 'loading'} disabled={mode === 'unavailable'} onPress={() => void run(async () => {
                  const r = await pay({ orderId, method });
                  if (r.status === 'failed') setError('Payment did not go through. You were not charged. Try again or use another method.');
                })} />
              </>
            )}
          </View>
        ) : null}
        {o.canCancel || o.status === 'pending_payment' ? (
          <Button title={o.status === 'pending_payment' ? 'Cancel order' : 'Cancel for a full refund'} variant="outline" disabled={busy} onPress={() => void run(() => cancel({ orderId }))} />
        ) : null}
        {o.status === 'served' ? <OrderClaim orderId={orderId} /> : null}
        {o.status !== 'pending_payment' ? <ChatButton thread={{ kind: 'order', id: orderId }} label="Message the restaurant" /> : null}
        {o.restaurant.phone ? <Button title="Call the restaurant" variant="ghost" onPress={() => void Linking.openURL(`tel:${o.restaurant.phone!.replace(/\s/g, '')}`)} /> : null}
      </View>
    </Screen>
  );
}
