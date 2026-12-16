import { dayRange } from '@kadao/core';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { usePayment } from '@kadao/ui/use-payment';
import { useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Lock, Receipt } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { useMoneyConfirmation } from '@/components/money-confirmation';
import { PayMethodChips, type PayMethod } from '@/components/pay-method-chips';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';
import { Button, Card, enterStep, GlassCard, Header, Icon, InfoNote, LoadingState, MotionView, Screen, SectionCard, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';

/** Stay checkout: the place confirmed, the guest pays its deposit + Kadao's fee; the rest at check-in. */
export function StayCheckoutScreen({ stayId }: { stayId: Id<'resortBookings'> }) {
  const t = useT();
  const stay = useQuery(api.resorts.getStay, { resortBookingId: stayId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const pay = useKeyedMutation(api.resorts.payStayDeposit);
  const [method, setMethod] = useState<PayMethod>('gcash');
  const { paying: busy, error, pay: runPay } = usePayment(errorMessage);
  const payOptions = usePayOptions();
  const confirmation = useMoneyConfirmation();

  if (stay === undefined || credit === undefined) {
    return (
      <Screen header={<Header title="Pay the deposit" />}>
        <LoadingState label="Preparing checkout…" />
      </Screen>
    );
  }
  if (!stay.depositDue || !stay.stayQuote) return <Redirect href="/tourist/resorts/stays" />;

  const q = stay.stayQuote;
  const { resortName } = stay;
  // Credit is used first, on Kadao's fee only (never on the place's deposit).
  const creditApplied = Math.min(credit, q.bookingFee);
  const dueNow = q.dueNow - creditApplied;
  const mode = payMode(payOptions, dueNow);
  const usesCredit = creditNote(credit, creditApplied, "Kadao's booking fee (credit never pays the deposit)");

  function submit(simulateFailure = false) {
    if (mode !== 'demo' && mode !== 'credit') return;
    confirmation.checkout({ amount: dueNow, credit: creditApplied, recipient: t('Kadao collects the booking fee and the deposit for {place}.', { place: resortName }), demo: mode === 'demo' }, () => {
      void runPay(() => pay({ resortBookingId: stayId, method, simulateFailure }), () => router.replace('/tourist/resorts/stays'));
    });
  }

  return (
    <Screen
      header={<Header title="Pay the deposit" />}
      footer={
        mode === 'qr' ? undefined : (
          <View className="gap-2">
            {mode === 'unavailable' ? (
              <InfoNote tone="error">Online payments are currently unavailable.</InfoNote>
            ) : error ? (
              <InfoNote tone="error">{error}</InfoNote>
            ) : null}
            <Button
              title={mode === 'unavailable' ? 'Payment unavailable' : dueNow === 0 ? 'Confirm with credit' : `Pay ${pesoExact(dueNow)}`}
              icon={<Icon as={Lock} size="sm" className="text-white" />}
              loading={busy || mode === 'loading'}
              disabled={mode === 'unavailable'}
              onPress={() => submit()}
            />
            {mode === 'demo' ? (
              <Text className="text-center text-xs text-faint" onPress={() => submit(true)}>
                Demo: simulate a failed payment
              </Text>
            ) : null}
          </View>
        )
      }>
      <View className="gap-5 px-6">
        <MotionView entering={enterStep(0)}>
          <GlassCard className="rounded-card-lg">
            <View className="items-center gap-1 bg-accent/40 p-5">
              <Text weight="semibold" className="text-xs uppercase tracking-widest text-primary">
                Pay now
              </Text>
              <Text weight="extrabold" className="text-4xl tracking-tight">
                {pesoExact(dueNow)}
              </Text>
              <Text weight="bold" className="text-center">{`${stay.resortName} · ${stay.roomName}`}</Text>
              <Text className="text-sm text-muted">{`${dayRange(stay.checkIn, stay.checkOut)} · ${q.nights} ${q.nights === 1 ? 'night' : 'nights'}`}</Text>
            </View>
          </GlassCard>
        </MotionView>
        <SectionCard Icon={Receipt} title="Breakdown" tone="success" index={1}>
          <Row label="Deposit (to the place)" amount={q.deposit} />
          <Row label="Kadao booking fee" amount={q.bookingFee} />
          {creditApplied ? <Row label="Kadao credit (fee only)" amount={-creditApplied} /> : null}
          <View className="border-t border-line pt-2">
            <Row label="Pay now" amount={dueNow} strong />
          </View>
          <Row label="Pay at check-in" amount={q.dueAtCheckIn} muted />
        </SectionCard>
        {usesCredit ? <InfoNote tone="success">{usesCredit}</InfoNote> : null}
        {mode === 'demo' ? (
          <Card>
            <PayMethodChips value={method} onChange={setMethod} />
          </Card>
        ) : null}
        {mode === 'qr' ? <QrPay subject={{ kind: 'stay', id: stayId }} amount={dueNow} /> : null}
        <Text className="text-xs text-muted">
          {`${mode === 'demo' ? 'Demo checkout: no real money moves. ' : ''}Cancelling after paying follows the place's own terms; ask Kadao for a refund from My stays.`}
        </Text>
      </View>
      {confirmation.dialog}
    </Screen>
  );
}

function Row({ label, amount, strong, muted }: { label: string; amount: number; strong?: boolean; muted?: boolean }) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text weight={strong ? 'bold' : 'regular'} className={muted ? 'text-sm text-muted' : 'text-sm'}>
        {label}
      </Text>
      <Text weight={strong ? 'bold' : 'semibold'} className={amount < 0 ? 'text-sm text-success' : muted ? 'text-sm text-muted' : 'text-sm'}>
        {amount < 0 ? `−${pesoExact(-amount)}` : pesoExact(amount)}
      </Text>
    </View>
  );
}
