import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Lock, Receipt, Wallet } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, enterStep, GlassCard, Header, Icon, InfoNote, LoadingState, MotionView, OptionRow, Screen, SectionCard, Text } from '@/components/ui';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';

import { FareBreakdown } from './fare-breakdown';

type Method = 'gcash' | 'maya';

/**
 * Draft 07 — Payment Checkout, adapted: only the booking fee is paid online.
 * The fare is cash to the driver. Demo uses a mock provider.
 */
export function CheckoutScreen({ bookingId }: { bookingId: Id<'bookings'> }) {
  const booking = useQuery(api.bookings.get, { bookingId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const pay = useKeyedMutation(api.bookings.payBookingFee);
  const [method, setMethod] = useState<Method>('gcash');
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const inFlight = useRef(false);

  if (!booking || credit === undefined) {
    return (
      <Screen header={<Header title="Checkout" />}>
        <LoadingState label="Preparing checkout…" />
      </Screen>
    );
  }

  // Already paid / cancelled (e.g. opened from a notification): show the status instead.
  if (booking.status !== 'pending_payment') {
    return <Redirect href={{ pathname: '/tourist/booking/[bookingId]', params: { bookingId } }} />;
  }

  const fee = booking.quote.bookingFee + booking.quote.deposit;
  const creditApplied = Math.min(credit, fee);
  const toPay = fee - creditApplied;

  /** creditOnly: credit covers everything. If the credit is gone meanwhile, nothing is charged and the methods show. */
  async function submit(simulateFailure = false, creditOnly = false) {
    if (!booking) return;
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setPaying(true);
    try {
      const r = await pay({ bookingId, method, simulateFailure, creditOnly });
      if (r.status === 'failed') setError('Payment did not go through. You were not charged. Try again or use another method.');
      else router.replace({ pathname: '/tourist/booking/[bookingId]', params: { bookingId, paid: '1' } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setPaying(false);
    }
  }

  const feeName = booking.kind === 'tour' ? 'service fee' : 'booking fee';
  const usesCredit = creditNote(credit, creditApplied, `the ${feeName}`);

  return (
    <Screen
      header={<Header title="Checkout" />}
      footer={
        <View className="gap-2">
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <Button
            title={toPay === 0 ? 'Confirm with credit' : `Pay ${pesoExact(toPay)} ${booking.kind === 'tour' ? 'service' : 'booking'} fee`}
            icon={<Icon as={Lock} size="sm" className="text-white" />}
            loading={paying}
            onPress={() => void submit(false, toPay === 0)}
          />
          {toPay > 0 ? (
            <Pressable onPress={() => void submit(true)} className="items-center py-1">
              <Text className="text-xs text-faint">Demo: simulate a failed payment</Text>
            </Pressable>
          ) : null}
        </View>
      }>
      <View className="gap-5 px-6">
        <MotionView entering={enterStep(0)}>
          <GlassCard className="rounded-card-lg">
            <View className="items-center gap-1 bg-primary-soft/60 p-5">
              <Text weight="semibold" className="text-xs uppercase tracking-widest text-primary">
                Pay now
              </Text>
              <Text weight="extrabold" className="text-4xl tracking-tight">
                {pesoExact(toPay)}
              </Text>
              <Text className="text-center text-sm text-muted">{booking.destinationName}</Text>
            </View>
          </GlassCard>
        </MotionView>

        <SectionCard Icon={Receipt} title="Payment summary" index={1}>
          <FareBreakdown
            kind={booking.kind}
            fare={booking.quote.fare}
            bookingFee={booking.quote.bookingFee}
            total={booking.quote.total}
            creditApplied={creditApplied}
            note={false}
          />
        </SectionCard>

        {usesCredit ? (
          <InfoNote tone="success">
            {usesCredit}
            {toPay === 0 ? ' Nothing is charged to GCash or Maya.' : ''}
          </InfoNote>
        ) : null}

        {toPay > 0 ? (
          <SectionCard Icon={Wallet} title={`Pay ${booking.kind === 'tour' ? 'service' : 'booking'} fee with`} index={2}>
            <View className="gap-2">
              <OptionRow
                title="GCash"
                detail="Demo wallet"
                selected={method === 'gcash'}
                onPress={() => setMethod('gcash')}
                leading={<MethodLogo letter="G" className="bg-primary" />}
              />
              <OptionRow
                title="Maya"
                detail="Demo wallet"
                selected={method === 'maya'}
                onPress={() => setMethod('maya')}
                leading={<MethodLogo letter="M" className="bg-success" />}
              />
            </View>
          </SectionCard>
        ) : null}

        <InfoNote tone="success">{`${pesoExact(booking.quote.fare)} cash to your driver at the end of the trip.`}</InfoNote>

        <View className="flex-row items-center justify-center gap-2">
          <Icon as={Lock} size="2xs" className="text-faint" />
          <Text className="text-xs text-faint">Demo checkout · no real money is charged</Text>
        </View>
      </View>
    </Screen>
  );
}

function MethodLogo({ letter, className }: { letter: string; className: string }) {
  return (
    <View className={`h-10 w-10 items-center justify-center rounded-input ${className}`}>
      <Text weight="extrabold" className="text-sm text-white">
        {letter}
      </Text>
    </View>
  );
}
