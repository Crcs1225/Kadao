import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { PayMethodChips, type PayMethod } from '@/components/pay-method-chips';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';
import { Button, Card, Header, Label, Screen, Text } from '@/components/ui';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';

/** Stay checkout: the place confirmed, the guest pays its deposit + Kadao's fee; the rest at check-in. */
export function StayCheckoutScreen({ stayId }: { stayId: Id<'resortBookings'> }) {
  const stay = useQuery(api.resorts.getStay, { resortBookingId: stayId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const pay = useKeyedMutation(api.resorts.payStayDeposit);
  const [method, setMethod] = useState<PayMethod>('gcash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const payOptions = usePayOptions();

  if (stay === undefined || credit === undefined) {
    return <Screen header={<Header title="Pay the deposit" />}><ActivityIndicator className="mt-16" color={colors.primary} /></Screen>;
  }
  if (!stay.depositDue || !stay.stayQuote) return <Redirect href="/tourist/resorts/stays" />;

  const q = stay.stayQuote;
  // Credit is used first, on Kadao's fee only (never on the place's deposit).
  const creditApplied = Math.min(credit, q.bookingFee);
  const dueNow = q.dueNow - creditApplied;
  const mode = payMode(payOptions, dueNow);
  const usesCredit = creditNote(credit, creditApplied, "Kadao's booking fee (credit never pays the deposit)");

  async function submit(simulateFailure = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await pay({ resortBookingId: stayId, method, simulateFailure });
      if (r.status === 'failed') setError('Payment did not go through. You were not charged. Try again or use another method.');
      else router.replace('/tourist/resorts/stays');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<Header title="Pay the deposit" />}
      footer={mode === 'qr' ? undefined :
        <View className="gap-2">
          {mode === 'unavailable' ? <Text className="text-sm text-danger">Online payments are currently unavailable.</Text> : error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button title={mode === 'unavailable' ? 'Payment unavailable' : dueNow === 0 ? 'Confirm with credit' : `Pay ${pesoExact(dueNow)}`} icon={<Lock size={16} color={colors.white} />} loading={busy || mode === 'loading'} disabled={mode === 'unavailable'} onPress={() => void submit()} />
          {mode === 'demo' ? <Text className="text-center text-xs text-faint" onPress={() => void submit(true)}>Demo: simulate a failed payment</Text> : null}
        </View>
      }>
      <View className="gap-5 px-6">
        <Card className="gap-1">
          <Label>{stay.resortName}</Label>
          <Text weight="bold">{stay.roomName} · {q.nights} {q.nights === 1 ? 'night' : 'nights'}</Text>
          <Text className="text-sm text-muted">{stay.checkIn} to {stay.checkOut}</Text>
        </Card>
        <Card className="gap-2">
          <Row label="Deposit (to the place)" amount={q.deposit} />
          <Row label="Kadao booking fee" amount={q.bookingFee} />
          {creditApplied ? <Row label="Kadao credit (fee only)" amount={-creditApplied} /> : null}
          <View className="border-t border-line pt-2"><Row label="Pay now" amount={dueNow} strong /></View>
          <Row label="Pay at check-in" amount={q.dueAtCheckIn} muted />
        </Card>
        {usesCredit ? <Card className="bg-cream"><Text weight="bold" className="text-sm">{usesCredit}</Text></Card> : null}
        {mode === 'demo' ? <PayMethodChips value={method} onChange={setMethod} /> : null}
        {mode === 'qr' ? <QrPay subject={{ kind: 'stay', id: stayId }} amount={dueNow} /> : null}
        <Text className="text-xs text-muted">{`${mode === 'demo' ? 'Demo checkout: no real money moves. ' : ''}Cancelling after paying follows the place's own terms; ask Kadao for a refund from My stays.`}</Text>
      </View>
    </Screen>
  );
}

function Row({ label, amount, strong, muted }: { label: string; amount: number; strong?: boolean; muted?: boolean }) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text weight={strong ? 'bold' : 'regular'} className={muted ? 'text-sm text-muted' : 'text-sm'}>{label}</Text>
      <Text weight={strong ? 'bold' : 'semibold'} className={amount < 0 ? 'text-sm text-success' : muted ? 'text-sm text-muted' : 'text-sm'}>
        {amount < 0 ? `−${pesoExact(-amount)}` : pesoExact(amount)}
      </Text>
    </View>
  );
}
