import { clockLabel, dayText } from '@kadao/core';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { useMoneyConfirmation } from '@/components/money-confirmation';
import { PayMethodChips, type PayMethod } from '@/components/pay-method-chips';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';
import { Button, Card, Header, Label, Loading, Screen, Text } from '@/components/ui';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { whenLabel } from '@/lib/time';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { usePayment } from '@kadao/ui/use-payment';

/** Guided tour checkout: the guide accepted, the tourist pays Kadao's fee online; the guide is paid in cash on the day. */
export function GuideCheckoutScreen({ guideBookingId }: { guideBookingId: Id<'guideBookings'> }) {
  const t = useT();
  const tour = useQuery(api.guideFees.get, { guideBookingId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const pay = useKeyedMutation(api.guideFees.pay);
  const [method, setMethod] = useState<PayMethod>('gcash');
  const { paying: busy, error, pay: runPay } = usePayment(errorMessage);
  const payOptions = usePayOptions();
  const confirmation = useMoneyConfirmation();

  if (tour === undefined || credit === undefined) {
    return <Screen header={<Header title="Confirm your tour" />}><Loading /></Screen>;
  }
  if (!tour.feeDue) return <Redirect href="/tourist/guides/mine" />;

  const creditApplied = Math.min(credit, tour.fee);
  const dueNow = tour.fee - creditApplied;
  const mode = payMode(payOptions, dueNow);
  const usesCredit = creditNote(credit, creditApplied, "Kadao's booking fee");

  function submit(simulateFailure = false) {
    if (mode !== 'demo' && mode !== 'credit') return;
    confirmation.checkout({ amount: dueNow, credit: creditApplied, recipient: t('Kadao receives this booking fee. Pay your guide separately in cash.'), demo: mode === 'demo' }, () => {
      void runPay(() => pay({ guideBookingId, method, simulateFailure }), () => router.replace('/tourist/guides/mine'));
    });
  }

  return (
    <Screen
      header={<Header title="Confirm your tour" />}
      footer={mode === 'qr' ? undefined :
        <Box className="gap-2">
          {mode === 'unavailable' ? <Text className="text-sm text-danger">Online payments are currently unavailable.</Text> : error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button title={mode === 'unavailable' ? 'Payment unavailable' : dueNow === 0 ? 'Confirm with credit' : `Pay ${pesoExact(dueNow)}`} icon={<Lock size={16} color={colors.white} />} loading={busy || mode === 'loading'} disabled={mode === 'unavailable'} onPress={() => void submit()} />
          {mode === 'demo' ? <Text className="text-center text-xs text-faint" onPress={() => void submit(true)}>Demo: simulate a failed payment</Text> : null}
        </Box>
      }>
      <Box className="gap-5 px-6">
        <Card className="gap-1">
          <Label>Local guide</Label>
          <Text weight="bold">{tour.guideName}</Text>
          <Text className="text-sm text-muted">{dayText(tour.date)} · {clockLabel(tour.startTime)} · {tour.groupSize} {tour.groupSize === 1 ? 'person' : 'people'}</Text>
        </Card>
        <Card className="gap-2">
          <Row label="Kadao booking fee" amount={tour.fee} />
          {creditApplied ? <Row label="Kadao credit" amount={-creditApplied} /> : null}
          <Box className="border-t border-line pt-2"><Row label="Pay now" amount={dueNow} strong /></Box>
          <Row label="Cash to the guide on the day" amount={tour.quote.total} muted />
        </Card>
        {usesCredit ? <Card className="bg-cream"><Text weight="bold" className="text-sm">{usesCredit}</Text></Card> : null}
        {mode === 'demo' ? <PayMethodChips value={method} onChange={setMethod} /> : null}
        {mode === 'qr' ? <QrPay subject={{ kind: 'guide', id: guideBookingId }} amount={dueNow} /> : null}
        <Text className="text-xs text-muted">{`${mode === 'demo' ? 'Demo checkout: no real money moves. ' : ''}${tour.payBy ? `Pay by ${whenLabel(tour.payBy)}, or the tour is cancelled. ` : ''}Cancel 24 hours or more before the tour and the fee comes back; later, Kadao keeps it.`}</Text>
      </Box>
      {confirmation.dialog}
    </Screen>
  );
}

function Row({ label, amount, strong, muted }: { label: string; amount: number; strong?: boolean; muted?: boolean }) {
  return (
    <Box className="flex-row justify-between gap-3">
      <Text weight={strong ? 'bold' : 'regular'} className={muted ? 'flex-1 text-sm text-muted' : 'flex-1 text-sm'}>{label}</Text>
      <Text weight={strong ? 'bold' : 'semibold'} className={amount < 0 ? 'text-sm text-success' : muted ? 'text-sm text-muted' : 'text-sm'}>
        {amount < 0 ? `−${pesoExact(-amount)}` : pesoExact(amount)}
      </Text>
    </Box>
  );
}
