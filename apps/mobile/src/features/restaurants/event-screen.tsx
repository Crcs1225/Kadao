import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, View } from 'react-native';

import { PayMethodChips, payMethodName, type PayMethod } from '@/components/pay-method-chips';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';
import { Badge, Button, Card, Chip, Header, Input, Label, Screen, Text } from '@/components/ui';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { manilaToday } from '@/lib/time';
import { ChatButton } from '@/features/chat/chat-button';

const STATUS: Record<string, { label: string; tone: 'warning' | 'success' | 'neutral' }> = {
  requested: { label: 'Waiting for the place', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  expired: { label: 'Not answered', tone: 'neutral' },
};

/** One event inquiry: the place's answer, the deposit to pay (Q24), withdraw or cancel while allowed. */
export function EventScreen({ eventId }: { eventId: Id<'restaurantEvents'> }) {
  const [today] = useState(() => manilaToday());
  const e = useQuery(api.restaurantEvents.get, { eventId, today });
  const cancel = useMutation(api.restaurantEvents.cancel);
  const [error, setError] = useState<string | null>(null);
  if (e === undefined) return <Screen header={<Header title="Event" />}><ActivityIndicator className="mt-10" color={colors.primary} /></Screen>;
  const st = STATUS[e.status] ?? STATUS.requested!;
  const canCancel = (e.status === 'requested' || e.status === 'accepted') && !e.payment && !e.completedAt;

  return (
    <Screen header={<Header title="Event inquiry" />}>
      <View className="gap-4 px-6">
        <Card className="gap-2">
          <View className="flex-row items-center justify-between gap-2">
            <Text weight="bold" className="flex-1 text-base">{e.occasion}</Text>
            <Badge label={st.label} tone={st.tone} />
          </View>
          <Text className="text-sm text-muted">{e.restaurant.name} · {e.date} at {e.time} · {e.guests} guests</Text>
          {e.restaurant.address ? <Text className="text-xs text-muted">{e.restaurant.address}</Text> : null}
          {e.message ? <Text className="text-sm">Your message: {e.message}</Text> : null}
          {e.reply ? <Text className="rounded-xl bg-cream p-3 text-sm">{e.restaurant.name}: {e.reply}</Text> : null}
          {e.status === 'requested' ? <Text className="text-xs text-muted">You get a notification as soon as the place answers.</Text> : null}
        </Card>
        {e.status === 'accepted' || e.payment ? <EventDeposit e={e} /> : null}
        {error ? <Text className="text-sm text-danger">{error}</Text> : null}
        {canCancel ? (
          <Button
            title={e.status === 'accepted' ? 'Cancel event' : 'Withdraw inquiry'}
            variant="outline"
            onPress={() => Alert.alert(e.status === 'accepted' ? 'Cancel this event with the place?' : 'Withdraw this inquiry?', undefined, [
              { text: 'Keep it', style: 'cancel' },
              { text: 'Yes', style: 'destructive', onPress: () => { setError(null); cancel({ eventId: e._id }).catch((err: unknown) => setError(errorMessage(err))); } },
            ])}
          />
        ) : null}
        <ChatButton thread={{ kind: 'event', id: e._id }} label="Message the place" />
        {e.restaurant.phone ? <Button title="Call the place" variant="ghost" onPress={() => void Linking.openURL(`tel:${e.restaurant.phone!.replace(/\s/g, '')}`)} /> : null}
      </View>
    </Screen>
  );
}

type Event = NonNullable<ReturnType<typeof useQuery<typeof api.restaurantEvents.get>>>;

function EventDeposit({ e }: { e: Event }) {
  const pay = useKeyedMutation(api.restaurantEvents.payDeposit);
  const credit = useQuery(api.bookings.creditBalance, {}) ?? 0;
  const [method, setMethod] = useState<PayMethod>('gcash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const payOptions = usePayOptions();
  if (e.deposit <= 0) return null;
  if (e.payment) {
    const p = e.payment;
    const text = p.status === 'refunded' ? 'Deposit refunded to you.'
      : p.status === 'released' ? 'Deposit paid to the place after the event.'
        : `Deposit paid by ${payMethodName(p.method)} (${p.reference}). Kept safe until the event is done.`;
    return <Card className="bg-success-soft"><Text className="text-sm">{text} Paid {pesoExact(p.charged + p.creditApplied)}.</Text></Card>;
  }
  if (!e.depositDue) return <Text className="text-sm text-muted">Deposit of {pesoExact(e.deposit)} was not paid in Kadao.</Text>;
  // Credit is used first, on Kadao's fee only (never on the place's deposit).
  const creditApplied = Math.min(credit, e.bookingFee);
  const toPay = e.deposit + e.bookingFee - creditApplied;
  const usesCredit = creditNote(credit, creditApplied, "Kadao's fee (credit never pays the deposit)");
  const mode = payMode(payOptions, toPay);
  return (
    <Card className="gap-3">
      <Text weight="bold">Pay the deposit to hold the date</Text>
      <Text className="text-sm">{pesoExact(e.deposit)} for {e.restaurant.name} + {pesoExact(e.bookingFee)} Kadao fee</Text>
      {usesCredit ? <Text weight="semibold" className="text-sm">{usesCredit}</Text> : null}
      <Text className="text-xs text-muted">Kept safe until the event is done, then given to the place. If the place cancels, everything comes back to you. After paying, ask the place if you need to cancel.</Text>
      {mode === 'qr' ? <QrPay subject={{ kind: 'event', id: e._id }} amount={toPay} /> : (
        <>
          {mode === 'demo' ? <PayMethodChips value={method} onChange={setMethod} /> : null}
          {mode === 'unavailable' ? <Text className="text-sm text-danger">Online payments are currently unavailable.</Text> : error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button title={mode === 'unavailable' ? 'Payment unavailable' : `Pay ${pesoExact(toPay)}`} loading={busy || mode === 'loading'} disabled={mode === 'unavailable'} onPress={() => {
            setBusy(true);
            setError(null);
            pay({ eventId: e._id, method })
              .then((r) => { if (r.status === 'failed') setError('The payment did not go through. Try again or use another method.'); }, (err: unknown) => setError(errorMessage(err)))
              .finally(() => setBusy(false));
          }} />
        </>
      )}
    </Card>
  );
}

const DAY = 86_400_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Ask a restaurant to host an event in its space; opens the inquiry once sent. */
export function EventInquiryForm({ restaurantId, name, capacity }: { restaurantId: Id<'restaurants'>; name: string; capacity: number }) {
  const request = useKeyedMutation(api.restaurantEvents.request);
  // From 2 days ahead (the place needs at least a day), for 4 weeks.
  const [days] = useState(() => Array.from({ length: 28 }, (_, i) => manilaToday(Date.now() + (i + 2) * DAY)));
  const [date, setDate] = useState(days[5]!);
  const [time, setTime] = useState('17:00');
  const [guests, setGuests] = useState('20');
  const [occasion, setOccasion] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(guests);
  const ready = TIME.test(time) && Number.isInteger(n) && n >= 2 && n <= capacity && occasion.trim().length >= 3;

  return (
    <View className="gap-3">
      <Label>Event place inquiry</Label>
      <Text className="text-sm text-muted">{name} hosts up to {capacity} guests. Ask first: the place answers with its terms, and a deposit if it wants one.</Text>
      <Input placeholder="Occasion, e.g. Birthday dinner" value={occasion} onChangeText={setOccasion} maxLength={80} accessibilityLabel="Occasion" />
      <View className="flex-row flex-wrap gap-2">
        {days.slice(0, 14).map((d) => <Chip key={d} label={d.slice(5)} selected={date === d} onPress={() => setDate(d)} />)}
      </View>
      <Input placeholder="Time (24h), e.g. 17:00" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" accessibilityLabel="Time" />
      <Input placeholder={`Guests (2 to ${capacity})`} value={guests} onChangeText={setGuests} keyboardType="number-pad" accessibilityLabel="Guests" />
      <Input placeholder="Message (optional): food, setup, budget…" value={message} onChangeText={setMessage} maxLength={1000} multiline accessibilityLabel="Message" />
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button title="Send inquiry" loading={busy} disabled={!ready} onPress={() => {
        setBusy(true);
        setError(null);
        request({ restaurantId, date, time, guests: n, occasion, message })
          .then((eventId) => router.replace({ pathname: '/tourist/restaurants/event/[eventId]', params: { eventId } }), (err: unknown) => setError(errorMessage(err)))
          .finally(() => setBusy(false));
      }} />
    </View>
  );
}
