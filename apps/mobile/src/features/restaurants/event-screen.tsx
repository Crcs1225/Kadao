import { countOf, dayText } from '@kadao/core';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { PartyPopper, Phone, Wallet, XCircle } from 'lucide-react-native';
import { Linking } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { DateCalendarField } from '@/components/date-calendar';
import { TimeField } from '@/components/time-field';
import { useMoneyConfirmation } from '@/components/money-confirmation';
import { PayMethodChips, payMethodName, type PayMethod } from '@/components/pay-method-chips';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';
import { ReceiptButton } from '@/features/booking/receipt-button';
import { ChatButton } from '@/features/chat/chat-button';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  enterStep,
  GlassCard,
  Header,
  Icon,
  InfoNote,
  Input,
  Label,
  LoadingState,
  MotionView,
  Screen,
  SectionCard,
  SummaryRow,
  Text,
} from '@/components/ui';
import { useT } from '@/lib/i18n';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { clockLabel, manilaToday } from '@/lib/time';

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
  const [confirming, setConfirming] = useState(false);
  if (e === undefined)
    return (
      <Screen header={<Header title="Event" />}>
        <LoadingState label="Loading your inquiry…" />
      </Screen>
    );
  const st = STATUS[e.status] ?? STATUS.requested!;
  const canCancel = e.canCancel;

  return (
    <Screen header={<Header title="Event inquiry" />}>
      <Box className="gap-4 px-6">
        <MotionView entering={enterStep(0)}>
          <GlassCard className="rounded-card-lg">
            <Box className="gap-2 bg-pink/40 p-5">
              <Box className="flex-row items-center justify-between gap-2">
                <Box className="h-11 w-11 items-center justify-center rounded-input bg-white">
                  <Icon as={PartyPopper} size="lg" className="text-primary" />
                </Box>
                <Badge label={st.label} tone={st.tone} />
              </Box>
              <Text weight="extrabold" className="text-xl">
                {e.occasion}
              </Text>
              <Text className="text-sm text-muted">{`${e.restaurant.name} · ${dayText(e.date)} at ${clockLabel(e.time)} · ${countOf(e.guests, 'guest')}`}</Text>
              {e.restaurant.address ? <Text className="text-xs text-muted">{e.restaurant.address}</Text> : null}
            </Box>
          </GlassCard>
        </MotionView>
        {e.message ? (
          <Card index={1} className="gap-1">
            <Text weight="bold" className="text-sm">
              Your message
            </Text>
            <Text className="text-sm text-muted">{e.message}</Text>
          </Card>
        ) : null}
        {e.reply ? <InfoNote>{`${e.restaurant.name}: ${e.reply}`}</InfoNote> : null}
        {e.status === 'requested' ? <InfoNote tone="warning">You get a notification as soon as the place answers.</InfoNote> : null}
        {e.status === 'accepted' || e.payment ? <EventDeposit e={e} /> : null}
        {e.payment ? <ReceiptButton kind="event" transactionId={eventId} /> : null}
        <ChatButton thread={{ kind: 'event', id: eventId }} label="Message the place" />
        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
        {canCancel ? (
          <Button
            title={e.status === 'accepted' ? 'Cancel event' : 'Withdraw inquiry'}
            variant="outline"
            textClassName="text-danger"
            onPress={() => setConfirming(true)}
          />
        ) : null}
        {e.restaurant.phone ? (
          <Button
            title="Call the place"
            variant="ghost"
            icon={<Icon as={Phone} size="sm" className="text-primary" />}
            onPress={() => void Linking.openURL(`tel:${e.restaurant.phone!.replace(/\s/g, '')}`)}
          />
        ) : null}
      </Box>
      <ConfirmDialog
        open={confirming}
        tone="danger"
        icon={<Icon as={XCircle} size="xl" className="text-danger" />}
        title={e.status === 'accepted' ? 'Cancel this event?' : 'Withdraw this inquiry?'}
        message={e.status === 'accepted' ? 'The place will be told right away.' : 'The place will no longer see your inquiry.'}
        confirmLabel="Yes"
        onConfirm={() => {
          setConfirming(false);
          setError(null);
          cancel({ eventId: e._id }).catch((err: unknown) => setError(errorMessage(err)));
        }}
        onClose={() => setConfirming(false)}
      />
    </Screen>
  );
}

type Event = NonNullable<ReturnType<typeof useQuery<typeof api.restaurantEvents.get>>>;

function EventDeposit({ e }: { e: Event }) {
  const t = useT();
  const confirmation = useMoneyConfirmation();
  const pay = useKeyedMutation(api.restaurantEvents.payDeposit);
  const credit = useQuery(api.bookings.creditBalance, {}) ?? 0;
  const [method, setMethod] = useState<PayMethod>('gcash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const payOptions = usePayOptions();
  if (e.deposit <= 0) return null;
  if (e.payment) {
    const p = e.payment;
    const text =
      p.status === 'refunded'
        ? 'Deposit refunded to you.'
        : p.status === 'released'
          ? 'Deposit paid to the place after the event.'
          : `Deposit paid by ${payMethodName(p.method)} (${p.reference}). Kept safe until the event is done.`;
    return <InfoNote tone="success">{`${text} Paid ${pesoExact(p.charged + p.creditApplied)}.`}</InfoNote>;
  }
  if (!e.depositDue) return <InfoNote>{`Deposit of ${pesoExact(e.deposit)} was not paid in Kadao.`}</InfoNote>;
  // Credit is used first, on Kadao's fee only (never on the place's deposit).
  const creditApplied = Math.min(credit, e.bookingFee);
  const toPay = e.deposit + e.bookingFee - creditApplied;
  const usesCredit = creditNote(credit, creditApplied, "Kadao's fee (credit never pays the deposit)");
  const mode = payMode(payOptions, toPay);
  return (
    <SectionCard Icon={Wallet} title="Pay the deposit to hold the date" tone="success">
      <SummaryRow label={`Deposit for ${e.restaurant.name}`} value={pesoExact(e.deposit)} />
      <SummaryRow label="Kadao fee" value={pesoExact(e.bookingFee)} />
      {usesCredit ? <InfoNote tone="success">{usesCredit}</InfoNote> : null}
      <Text className="text-xs text-muted">
        Kept safe until the event is done, then given to the place. If the place cancels, everything comes back to you. After paying, ask the place if you need
        to cancel.
      </Text>
      {mode === 'qr' ? <QrPay subject={{ kind: 'event', id: e._id }} amount={toPay} /> : null}
      {mode === 'demo' ? <PayMethodChips value={method} onChange={setMethod} /> : null}
      {mode === 'unavailable' ? <InfoNote tone="error">Online payments are currently unavailable.</InfoNote> : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      {mode === 'qr' ? null : <Button
        title={mode === 'unavailable' ? 'Payment unavailable' : `Pay ${pesoExact(toPay)}`}
        loading={busy || mode === 'loading'}
        disabled={mode === 'unavailable'}
        onPress={() => {
          if (mode !== 'demo' && mode !== 'credit') return;
          confirmation.checkout({ amount: toPay, credit: creditApplied, demo: mode === 'demo',
            recipient: t('Kadao holds the deposit for {place} until the event is over.', { place: e.restaurant.name }) }, () => {
            setBusy(true);
            setError(null);
            pay({ eventId: e._id, method })
              .then(
                (r) => {
                  if (r.status === 'failed') setError('The payment did not go through. Try again or use another method.');
                },
                (err: unknown) => setError(errorMessage(err)),
              )
              .finally(() => setBusy(false));
          });
        }}
      />}
      {confirmation.dialog}
    </SectionCard>
  );
}

const DAY = 86_400_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Ask a restaurant to host an event in its space; opens the inquiry once sent. */
export function EventInquiryForm({ restaurantId, name, capacity, maxDaysAhead }: { restaurantId: Id<'restaurants'>; name: string; capacity: number; maxDaysAhead: number }) {
  const request = useKeyedMutation(api.restaurantEvents.request);
  const [now, setNow] = useState(Date.now);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('17:00');
  const [guests, setGuests] = useState('20');
  const [occasion, setOccasion] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(guests);
  const at = date && TIME.test(time) ? Date.parse(`${date}T${time}:00+08:00`) : NaN;
  const withinWindow = at >= now + DAY && at <= now + maxDaysAhead * DAY;
  const ready = withinWindow && Number.isInteger(n) && n >= 2 && n <= capacity && occasion.trim().length >= 3;
  const windowHint = `Choose a time in Philippine time, at least 24 hours and up to ${maxDaysAhead} days ahead.`;

  return (
    <Box className="gap-3">
      <Label>Event place inquiry</Label>
      <InfoNote>{`${name} hosts up to ${capacity} guests. Ask first: the place answers with its terms, and a deposit if it wants one.`}</InfoNote>
      <Input placeholder="Occasion, e.g. Birthday dinner" value={occasion} onChangeText={setOccasion} maxLength={80} accessibilityLabel="Occasion" />
      <DateCalendarField
        label="Choose event date"
        date={date}
        firstDate={manilaToday(now + DAY)}
        lastDate={manilaToday(now + maxDaysAhead * DAY)}
        onOpen={() => setNow(Date.now())}
        onSelect={(selected) => {
          setDate(selected);
          setError(null);
        }}
      />
      <TimeField label="Start time" value={time} onSelect={setTime} />
      <Text className={Number.isFinite(at) && !withinWindow ? 'text-xs font-bold text-ink' : 'text-xs text-muted'}>{windowHint}</Text>
      <Input placeholder={`Guests (2 to ${capacity})`} value={guests} onChangeText={setGuests} keyboardType="number-pad" accessibilityLabel="Guests" />
      <Input
        placeholder="Message (optional): food, setup, budget…"
        value={message}
        onChangeText={setMessage}
        maxLength={1000}
        multiline
        accessibilityLabel="Message"
      />
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button
        title="Send inquiry"
        loading={busy}
        disabled={!ready}
        onPress={() => {
          const submittedAt = Date.now();
          if (at < submittedAt + DAY || at > submittedAt + maxDaysAhead * DAY) {
            setNow(submittedAt);
            return;
          }
          setBusy(true);
          setError(null);
          request({ restaurantId, date, time, guests: n, occasion, message })
            .then(
              (eventId) => router.replace({ pathname: '/tourist/restaurants/event/[eventId]', params: { eventId } }),
              (err: unknown) => setError(errorMessage(err)),
            )
            .finally(() => setBusy(false));
        }}
      />
    </Box>
  );
}
