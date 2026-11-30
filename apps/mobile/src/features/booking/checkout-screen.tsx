import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Banknote, Check, Lock } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Badge, Button, Card, Header, Label, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { errorMessage, pesoExact } from '@/lib/format';

import { FareBreakdown } from './fare-breakdown';

type Method = 'gcash' | 'maya';

/**
 * Draft 07 — Payment Checkout, adapted: only the booking fee is paid online.
 * The TODA fare is cash to the driver. Demo uses a mock provider.
 */
export function CheckoutScreen({ bookingId }: { bookingId: Id<'bookings'> }) {
  const booking = useQuery(api.bookings.get, { bookingId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const pay = useKeyedMutation(api.bookings.payBookingFee);
  const [method, setMethod] = useState<Method>('gcash');
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const inFlight = useRef(false);
  const autoConfirmed = useRef(false);
  const coveredByCredit = !!booking && credit !== undefined && booking.status === 'pending_payment' && credit >= booking.quote.bookingFee + booking.quote.deposit;

  // TC-D-12-02: credit that covers the whole fee needs no checkout; confirm it straight away (once).
  useEffect(() => {
    if (coveredByCredit && !autoConfirmed.current) {
      autoConfirmed.current = true;
      void submit(false, true);
    }
  });

  if (!booking || credit === undefined) {
    return (
      <Screen header={<Header title="Checkout" />}>
        <ActivityIndicator className="mt-16" color={colors.primary} />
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

  /** creditOnly: the automatic path. If the credit is gone meanwhile, nothing is charged and the form shows. */
  async function submit(simulateFailure = false, creditOnly = false) {
    if (!booking) return;
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setPaying(true);
    try {
      const r = await pay({ bookingId, method, simulateFailure, creditOnly });
      if (r.status === 'failed') setError('Payment did not go through. You were not charged. Try again or use another method.');
      else router.replace({ pathname: '/tourist/booking/[bookingId]', params: { bookingId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setPaying(false);
    }
  }

  if (toPay === 0 && !error) {
    return (
      <Screen header={<Header title="Checkout" />}>
        <View className="mt-16 items-center gap-3 px-6">
          <ActivityIndicator color={colors.primary} />
          <Text className="text-center text-sm text-muted">Your credit covers the fee. Confirming your booking…</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header title="Checkout" />}
      footer={
        <View className="gap-2">
          {error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button
            title={toPay === 0 ? 'Confirm with credit' : `Pay ${pesoExact(toPay)} ${booking.kind === "tour" ? "service" : "booking"} fee`}
            icon={<Lock size={16} color={colors.white} />}
            loading={paying}
            onPress={() => void submit()}
          />
          {toPay > 0 ? (
            <Pressable onPress={() => void submit(true)} className="items-center py-1">
              <Text className="text-xs text-faint">Demo: simulate a failed payment</Text>
            </Pressable>
          ) : null}
        </View>
      }>
      <View className="gap-6 px-6">
        <Card>
          <Label className="mb-2">Payment Summary · {booking.destinationName}</Label>
          <FareBreakdown kind={booking.kind} fare={booking.quote.fare} bookingFee={booking.quote.bookingFee} total={booking.quote.total} creditApplied={creditApplied} note={false} />
        </Card>

        {toPay > 0 ? (<View>
          <Label className="mb-3">Pay {booking.kind === "tour" ? "service" : "booking"} fee with</Label>
          <View className="gap-3">
            <MethodRow name="GCash" detail="Demo wallet" selected={method === 'gcash'} onPress={() => setMethod('gcash')} />
            <MethodRow name="Maya" detail="Demo wallet" selected={method === 'maya'} onPress={() => setMethod('maya')} />
          </View>
        </View>) : null}

        <Card className="flex-row items-center gap-4 bg-cream">
          <Banknote size={22} color={colors.success} />
          <View className="flex-1">
            <Text weight="bold" className="text-sm">
              {pesoExact(booking.quote.fare)} cash to your driver
            </Text>
            <Text className="text-xs text-muted">Pay the TODA fare directly to the driver at the end of the trip.</Text>
          </View>
        </Card>

        <View className="flex-row items-center justify-center gap-2">
          <Lock size={12} color={colors.faint} />
          <Text className="text-xs text-faint">Demo checkout · no real money is charged</Text>
        </View>
      </View>
    </Screen>
  );
}

function MethodRow({ name, detail, selected, onPress }: { name: string; detail: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      className={cn('min-h-16 flex-row items-center gap-4 rounded-card border bg-white px-5 py-4', selected ? 'border-primary' : 'border-line')}>
      <View className={cn('h-10 w-10 items-center justify-center rounded-xl', name === 'GCash' ? 'bg-primary' : 'bg-success')}>
        <Text weight="extrabold" className="text-sm text-white">
          {name[0]}
        </Text>
      </View>
      <View className="flex-1">
        <Text weight="bold">{name}</Text>
        <Text className="text-xs text-muted">{detail}</Text>
      </View>
      {selected ? (
        <View className="h-6 w-6 items-center justify-center rounded-full bg-primary">
          <Check size={14} color={colors.white} />
        </View>
      ) : (
        <Badge label="Select" tone="neutral" />
      )}
    </Pressable>
  );
}
