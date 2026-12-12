import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Linking, useWindowDimensions, View } from 'react-native';
import { useState } from 'react';

import { Lock, MapPin, Phone, Wallet, XCircle } from 'lucide-react-native';

import { PayMethodChips, type PayMethod } from '@/components/pay-method-chips';
import {
  Badge,
  Button,
  ConfirmDialog,
  Divider,
  enterStep,
  GlassCard,
  Header,
  Icon,
  InfoNote,
  LoadingState,
  MotionView,
  Screen,
  SectionCard,
  SuccessHero,
  SummaryRow,
  Text,
  Tracker,
} from '@/components/ui';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';
import { ReceiptButton } from '@/features/booking/receipt-button';
import { ChatButton } from '@/features/chat/chat-link';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { useDemoPayments } from '@/lib/session';

import { OrderClaim } from './order-claim';
import { OrderProgressArt } from './order-progress-art';
import { METHOD_LABEL } from './restaurants-screen';

const STATUS: Record<string, string> = {
  pending_payment: 'Waiting for payment',
  requested: 'Waiting for the restaurant',
  confirmed: 'Accepted',
  preparing: 'Preparing',
  cooking: 'Cooking',
  ready: 'Ready',
  out_for_delivery: 'On the way',
  served: 'Done',
  no_show: 'Not picked up',
  declined: 'Declined',
  expired: 'Not answered',
  cancelled: 'Cancelled',
};

/** One pre-order: pay it, follow the kitchen phases, cancel while allowed, call the restaurant. */
export function OrderScreen({ orderId }: { orderId: Id<'restaurantOrders'> }) {
  const o = useQuery(api.restaurantOrders.get, { orderId });
  const pay = useKeyedMutation(api.restaurantOrders.pay);
  const credit = useQuery(api.bookings.creditBalance, {}) ?? 0;
  const cancel = useMutation(api.restaurantOrders.cancel);
  const [method, setMethod] = useState<PayMethod>('gcash');
  const demoPayments = useDemoPayments();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  if (o === undefined)
    return (
      <Screen header={<Header title="Order" />}>
        <LoadingState label="Loading your order…" />
      </Screen>
    );

  // Credit is used first, on Kadao's fee only (never on the meal).
  const creditApplied = o ? Math.min(credit, o.quote.bookingFee) : 0;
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
      setConfirmCancel(false);
    }
  };
  const phaseIndex = o.phases.indexOf(o.status);
  const ended = ['declined', 'expired', 'cancelled', 'no_show'].includes(o.status);
  // Just paid and waiting for the kitchen: celebrate.
  const justPaid = !!o.payment && (o.status === 'requested' || o.status === 'confirmed');

  return (
    <Screen
      header={<Header title={`Order ${o.code}`} />}
      footer={
        o.status === 'pending_payment' ? (
          <View className="gap-2">
            {error ? <InfoNote tone="error">{error}</InfoNote> : null}
            <Button
              title={`Pay ${pesoExact(o.quote.total - creditApplied)}`}
              icon={<Icon as={Lock} size="sm" className="text-white" />}
              loading={busy}
              onPress={() =>
                void run(async () => {
                  const r = await pay({ orderId, method });
                  if (r.status === 'failed') setError('Payment did not go through. You were not charged. Try again or use another method.');
                })
              }
            />
          </View>
        ) : undefined
      }>
      <View className="gap-5 px-6">
        {justPaid ? (
          <SuccessHero
            title="Order placed!"
            body={`${o.restaurant.name} gets your order now. We'll tell you when the kitchen starts.`}
            code={o.code}
            codeLabel="Order"
          />
        ) : (
          <MotionView entering={enterStep(0)}>
            <GlassCard className="rounded-card-lg">
              <View className="gap-2 bg-pink/40 p-5">
                <View className="flex-row items-center justify-between gap-2">
                  <Text weight="extrabold" className="flex-1 text-xl">
                    {o.restaurant.name}
                  </Text>
                  <Badge label={STATUS[o.status] ?? o.status} tone={ended ? 'danger' : o.status === 'served' ? 'success' : 'primary'} />
                </View>
                <Text className="text-sm text-muted">{`${METHOD_LABEL[o.fulfillment]} · ${o.date} at ${o.time}${o.fulfillment === 'dine_in' ? ` · ${o.pax} pax` : ''}`}</Text>
                {o.deliveryAddress ? <Text className="text-sm text-muted">{`Deliver to ${o.deliveryAddress}`}</Text> : null}
              </View>
            </GlassCard>
          </MotionView>
        )}
        {o.declineReason ? <InfoNote tone="error">{`Reason: ${o.declineReason}`}</InfoNote> : null}

        {phaseIndex >= 0 ? (
          <SectionCard title="Order progress" index={1}>
            <View className="flex-row items-center gap-3">
              <View className="min-w-0 flex-1">
                <Tracker steps={o.phases.map((p) => STATUS[p] ?? p)} current={phaseIndex} />
              </View>
              {width >= 360 && fontScale <= 1.25 ? <OrderProgressArt status={o.status} /> : null}
            </View>
            {o.status === 'out_for_delivery' ? (
              <Button title="Track delivery" variant="outline" icon={<Icon as={MapPin} size="sm" className="text-primary" />}
                onPress={() => router.push({ pathname: '/tourist/live', params: { activity: orderId } })} />
            ) : null}
          </SectionCard>
        ) : null}

        <SectionCard title="Your order" index={2}>
          <View className="gap-1">
            {o.items.map((i) => (
              <SummaryRow key={i.name} label={`${i.qty} × ${i.name}`} value={pesoExact(i.price * i.qty)} />
            ))}
            {o.quote.deliveryFee ? <SummaryRow label="Delivery fee" value={pesoExact(o.quote.deliveryFee)} /> : null}
            <SummaryRow label="Kadao booking fee" value={pesoExact(o.quote.bookingFee)} />
            <Divider />
            <SummaryRow label="Total" value={pesoExact(o.quote.total)} strong alignBaseline />
          </View>
          {o.payment ? (
            <InfoNote tone="success">{`Paid by ${o.payment.method.toUpperCase()} · ${o.payment.reference}${o.payment.refunded ? ` · ${pesoExact(o.payment.refunded)} refunded` : ''}`}</InfoNote>
          ) : null}
        </SectionCard>

        {o.payment ? <ReceiptButton kind="order" transactionId={orderId} /> : null}
        {o.status !== 'pending_payment' ? <ChatButton subject={{ kind: 'order', id: orderId }} label="Message restaurant" /> : null}
        {o.status !== 'pending_payment' && error ? <InfoNote tone="error">{error}</InfoNote> : null}
        {o.status === 'pending_payment' ? (
          <SectionCard Icon={Wallet} title="Payment" index={3}>
            {usesCredit ? <InfoNote tone="success">{usesCredit}</InfoNote> : null}
            <PayMethodChips value={method} onChange={setMethod} />
            {demoPayments ? <Text className="text-xs text-muted">Demo checkout: no real money moves.</Text> : null}
          </SectionCard>
        ) : null}
        {o.canCancel || o.status === 'pending_payment' ? (
          <Button
            title={o.status === 'pending_payment' ? 'Cancel order' : 'Cancel for a full refund'}
            variant="outline"
            textClassName="text-danger"
            disabled={busy}
            onPress={() => setConfirmCancel(true)}
          />
        ) : null}
        {o.status === 'served' ? <OrderClaim orderId={orderId} /> : null}
        {o.restaurant.phone ? (
          <Button
            title="Call the restaurant"
            variant="ghost"
            icon={<Icon as={Phone} size="sm" className="text-primary" />}
            onPress={() => void Linking.openURL(`tel:${o.restaurant.phone!.replace(/\s/g, '')}`)}
          />
        ) : null}
      </View>

      <ConfirmDialog
        open={confirmCancel}
        tone="danger"
        icon={<Icon as={XCircle} size="xl" className="text-danger" />}
        title="Cancel this order?"
        message={o.status === 'pending_payment' ? 'Nothing has been paid yet.' : 'You get a full refund, since the kitchen has not started.'}
        confirmLabel="Cancel order"
        loading={busy}
        onConfirm={() => void run(() => cancel({ orderId }))}
        onClose={() => setConfirmCancel(false)}
      />
    </Screen>
  );
}
