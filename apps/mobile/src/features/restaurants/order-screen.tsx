import { dayText } from '@kadao/core';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { usePayment } from '@kadao/ui/use-payment';
import { useSubmit } from '@kadao/ui/use-submit';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Lock, MapPin, Phone, Wallet, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, useWindowDimensions } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { useMoneyConfirmation } from '@/components/money-confirmation';
import { PayMethodChips, type PayMethod } from '@/components/pay-method-chips';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';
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
import { ReceiptButton } from '@/features/booking/receipt-button';
import { ChatButton } from '@/features/chat/chat-button';
import { useT } from '@/lib/i18n';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';
import { clockLabel } from '@/lib/time';

import { OrderClaim } from './order-claim';
import { OrderProgressArt } from './order-progress-art';
import { METHOD_LABEL } from './restaurants-screen';
import { CheckInPassButton } from '@/features/check-in/check-in-pass';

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

/** One pre-order: pay it, follow the kitchen phases, cancel while allowed, message or call the restaurant. */
export function OrderScreen({ orderId }: { orderId: Id<'restaurantOrders'> }) {
  const t = useT();
  const o = useQuery(api.restaurantOrders.get, { orderId });
  const pay = useKeyedMutation(api.restaurantOrders.pay);
  const credit = useQuery(api.bookings.creditBalance, {}) ?? 0;
  const cancel = useMutation(api.restaurantOrders.cancel);
  const [method, setMethod] = useState<PayMethod>('gcash');
  const payOptions = usePayOptions();
  const confirmation = useMoneyConfirmation();
  const { pending: saving, error: saveError, run: submit } = useSubmit(errorMessage);
  // Paying shares the checkout's pay button (@kadao/ui/use-payment); cancelling is a plain save.
  const { paying, error: payError, pay: payNow } = usePayment(errorMessage);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const busy = saving || paying;
  const error = payError ?? saveError;
  if (o === undefined)
    return (
      <Screen header={<Header title="Order" />}>
        <LoadingState label="Loading your order…" />
      </Screen>
    );

  // Credit is used first, on Kadao's fee only (never on the meal).
  const creditApplied = o ? Math.min(credit, o.quote.bookingFee) : 0;
  const dueNow = o ? o.quote.total - creditApplied : 0;
  const mode = payMode(payOptions, dueNow);
  const usesCredit = o ? creditNote(credit, creditApplied, "Kadao's booking fee (credit never pays the meal)") : null;

  const phaseIndex = o.phases.indexOf(o.status);
  const ended = ['declined', 'expired', 'cancelled', 'no_show'].includes(o.status);
  // Just paid and waiting for the restaurant's answer: celebrate. Once it accepts, the tracker tells the news.
  const justPaid = !!o.payment && o.status === 'requested';
  const payButton = o.status === 'pending_payment' && mode !== 'qr';

  return (
    <Screen
      header={<Header title={`Order ${o.code}`} />}
      footer={
        payButton ? (
          <Box className="gap-2">
            {error ? <InfoNote tone="error">{error}</InfoNote> : null}
            {mode === 'unavailable' ? <InfoNote tone="error">Online payments are currently unavailable.</InfoNote> : null}
            <Button
              title={mode === 'unavailable' ? 'Payment unavailable' : dueNow === 0 ? 'Confirm with credit' : `Pay ${pesoExact(dueNow)}`}
              icon={<Icon as={Lock} size="sm" className="text-white" />}
              loading={busy || mode === 'loading'}
              disabled={mode === 'unavailable'}
              onPress={() => {
                if (mode !== 'demo' && mode !== 'credit') return;
                confirmation.checkout({ amount: dueNow, credit: creditApplied, demo: mode === 'demo',
                  recipient: t('Kadao collects the booking fee and payment for {place}.', { place: o.restaurant.name }) },
                () => { void payNow(() => pay({ orderId, method }), () => undefined); });
              }}
            />
          </Box>
        ) : undefined
      }>
      <Box className="gap-5 px-6">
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
              <Box className="gap-2 bg-pink/40 p-5">
                {/* Over the name: beside it, a long name had half the width. */}
                <Box className="flex-row">
                  <Badge label={STATUS[o.status] ?? o.status} tone={ended ? 'danger' : o.status === 'served' ? 'success' : 'primary'} />
                </Box>
                <Text weight="extrabold" className="text-xl">{o.restaurant.name}</Text>
                <Text className="text-sm text-muted">{`${METHOD_LABEL[o.fulfillment]} · ${dayText(o.date)} at ${clockLabel(o.time)}${o.fulfillment === 'dine_in' ? ` · ${o.pax} pax` : ''}`}</Text>
                {o.deliveryAddress ? <Text className="text-sm text-muted">{`Deliver to ${o.deliveryAddress}`}</Text> : null}
              </Box>
            </GlassCard>
          </MotionView>
        )}
        {o.declineReason ? <InfoNote tone="error">{`Reason: ${o.declineReason}`}</InfoNote> : null}

        {phaseIndex >= 0 ? (
          <SectionCard title="Order progress" index={1}>
            <Box className="flex-row items-center gap-3">
              <Box className="min-w-0 flex-1">
                <Tracker steps={o.phases.map((p) => STATUS[p] ?? p)} current={phaseIndex} />
              </Box>
              {width >= 360 && fontScale <= 1.25 ? <OrderProgressArt status={o.status} /> : null}
            </Box>
            {o.rider && o.status === 'out_for_delivery' ? (
              <Text className="text-sm text-muted">{`Rider: ${o.rider.name} · ${o.rider.vehicle} ${o.rider.plate}`}</Text>
            ) : null}
            {o.status === 'out_for_delivery' ? (
              <Button
                title="Track delivery"
                variant="outline"
                icon={<Icon as={MapPin} size="sm" className="text-primary" />}
                onPress={() => router.push({ pathname: '/tourist/live', params: { activity: orderId } })}
              />
            ) : null}
          </SectionCard>
        ) : null}

        <SectionCard title="Your order" index={2}>
          <Box className="gap-1">
            {o.items.map((i, index) => (
              <SummaryRow key={index} label={`${i.qty} × ${i.name}`} value={pesoExact(i.price * i.qty)} />
            ))}
            {o.quote.deliveryFee ? <SummaryRow label="Delivery fee" value={pesoExact(o.quote.deliveryFee)} /> : null}
            <SummaryRow label="Kadao booking fee" value={pesoExact(o.quote.bookingFee)} />
            <Divider />
            <SummaryRow label="Total" value={pesoExact(o.quote.total)} strong alignBaseline />
          </Box>
          {o.payment ? (
            <InfoNote tone="success">{`Paid by ${o.payment.method.toUpperCase()} · ${o.payment.reference}${o.payment.refunded ? ` · ${pesoExact(o.payment.refunded)} refunded` : ''}`}</InfoNote>
          ) : null}
        </SectionCard>

        {['requested', 'confirmed', 'preparing', 'cooking', 'ready'].includes(o.status) && o.fulfillment !== 'delivery' ? <CheckInPassButton kind="food" bookingId={orderId} /> : null}
        {o.payment ? <ReceiptButton kind="order" transactionId={orderId} /> : null}
        {o.status !== 'pending_payment' ? <ChatButton thread={{ kind: 'order', id: orderId }} label="Message the restaurant" /> : null}
        {!payButton && error ? <InfoNote tone="error">{error}</InfoNote> : null}
        {o.status === 'pending_payment' ? (
          <SectionCard Icon={Wallet} title="Payment" index={3}>
            {usesCredit ? <InfoNote tone="success">{usesCredit}</InfoNote> : null}
            {mode === 'qr' ? <QrPay subject={{ kind: 'restaurantOrder', id: orderId }} amount={dueNow} /> : null}
            {mode === 'demo' ? (
              <>
                <PayMethodChips value={method} onChange={setMethod} />
                <Text className="text-xs text-muted">Demo checkout: no real money moves.</Text>
              </>
            ) : null}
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
      </Box>

      <ConfirmDialog
        open={confirmCancel}
        tone="danger"
        icon={<Icon as={XCircle} size="xl" className="text-danger" />}
        title="Cancel this order?"
        message={o.status === 'pending_payment' ? 'Nothing has been paid yet.' : 'You get a full refund, since the kitchen has not started.'}
        confirmLabel="Cancel order"
        loading={busy}
        onConfirm={() => void submit('order', () => cancel({ orderId })).finally(() => setConfirmCancel(false))}
        onClose={() => setConfirmCancel(false)}
      />
      {confirmation.dialog}
    </Screen>
  );
}
