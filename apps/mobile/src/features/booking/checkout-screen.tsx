import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Banknote, Check, Lock } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Badge, Button, Card, Header, Label, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';

import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';

import { FareBreakdown } from './fare-breakdown';
import { useT } from '@/lib/i18n';

type Method = 'gcash' | 'maya';

/**
 * Draft 07 — Payment Checkout. A private ride (charter) is paid in full online; a tour pays only its
 * service fee online and the package in cash to the driver. Paid by Kadao's QR (an admin confirms)
 * once set up, else by the demo wallet on the demo deployment.
 */
export function CheckoutScreen({ bookingId }: { bookingId: Id<'bookings'> }) {
  const t = useT();
  const booking = useQuery(api.bookings.get, { bookingId });
  const credit = useQuery(api.bookings.creditBalance, {});
  const pay = useKeyedMutation(api.bookings.payBookingFee);
  const [method, setMethod] = useState<Method>('gcash');
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const inFlight = useRef(false);
  const payOptions = usePayOptions();

  if (!booking || credit === undefined) {
    return (
      <Screen header={<Header title={t("Checkout")} />}>
        <ActivityIndicator className="mt-16" color={colors.primary} />
      </Screen>
    );
  }

  // Already paid / cancelled (e.g. opened from a notification): show the status instead.
  if (booking.status !== 'pending_payment') {
    return <Redirect href={{ pathname: '/tourist/booking/[bookingId]', params: { bookingId } }} />;
  }

  const prepaid = booking.quote.prepaid === true;
  const fee = prepaid ? booking.quote.total : booking.quote.bookingFee + booking.quote.deposit;
  const creditApplied = Math.min(credit, fee);
  const toPay = fee - creditApplied;
  const mode = payMode(payOptions, toPay);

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
      else router.replace({ pathname: '/tourist/booking/[bookingId]', params: { bookingId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setPaying(false);
    }
  }

  const feeName = prepaid ? 'ride' : booking.kind === 'tour' ? 'service fee' : 'booking fee';
  const usesCredit = creditNote(credit, creditApplied, `the ${feeName}`);

  return (
    <Screen
      header={<Header title={t("Checkout")} />}
      footer={mode === 'qr' ? undefined :
        <View className="gap-2">
          {mode === 'unavailable' ? <Text className="text-sm text-danger">{t("Online payments are currently unavailable.")}</Text> : error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button
            title={mode === 'unavailable' ? 'Payment unavailable' : toPay === 0 ? 'Confirm with credit' : prepaid ? `Pay ${pesoExact(toPay)}` : `Pay ${pesoExact(toPay)} ${booking.kind === "tour" ? "service" : "booking"} fee`}
            icon={<Lock size={16} color={colors.white} />}
            loading={paying || mode === 'loading'}
            disabled={mode === 'unavailable'}
            onPress={() => void submit(false, toPay === 0)}
          />
          {mode === 'demo' ? (
            <Pressable onPress={() => void submit(true)} className="items-center py-1">
              <Text className="text-xs text-faint">{t("Demo: simulate a failed payment")}</Text>
            </Pressable>
          ) : null}
        </View>
      }>
      <View className="gap-6 px-6">
        <Card>
          <Label className="mb-2">Payment Summary · {booking.destinationName}</Label>
          <FareBreakdown kind={booking.kind} prepaid={prepaid} fare={booking.quote.fare} bookingFee={booking.quote.bookingFee} total={booking.quote.total} creditApplied={creditApplied} note={false} />
        </Card>

        {usesCredit ? (
          <Card className="bg-cream">
            <Text weight="bold" className="text-sm">{usesCredit}</Text>
            {toPay === 0 ? <Text className="mt-1 text-xs text-muted">{t("Nothing is charged to GCash or Maya.")}</Text> : null}
          </Card>
        ) : null}

        {mode === 'qr' ? <QrPay subject={{ kind: 'booking', id: bookingId }} amount={toPay} /> : null}

        {mode === 'demo' ? (<View>
          <Label className="mb-3">{prepaid ? 'Pay with' : `Pay ${booking.kind === "tour" ? "service" : "booking"} fee with`}</Label>
          <View className="gap-3">
            <MethodRow name="GCash" detail="Demo wallet" selected={method === 'gcash'} onPress={() => setMethod('gcash')} />
            <MethodRow name="Maya" detail="Demo wallet" selected={method === 'maya'} onPress={() => setMethod('maya')} />
          </View>
        </View>) : null}

        {prepaid ? null : (
          <Card className="flex-row items-center gap-4 bg-cream">
            <Banknote size={22} color={colors.success} />
            <View className="flex-1">
              <Text weight="bold" className="text-sm">
                {pesoExact(booking.quote.fare)} cash to your driver
              </Text>
              <Text className="text-xs text-muted">Pay the {booking.kind === 'tour' ? 'package price' : 'fare'} directly to the driver at the end of the trip.</Text>
            </View>
          </Card>
        )}

        {mode === 'demo' ? (
          <View className="flex-row items-center justify-center gap-2">
            <Lock size={12} color={colors.faint} />
            <Text className="text-xs text-faint">{t("Demo checkout · no real money is charged")}</Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

function MethodRow({ name, detail, selected, onPress }: { name: string; detail: string; selected: boolean; onPress: () => void }) {
  const t = useT();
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
        <Badge label={t("Select")} tone="neutral" />
      )}
    </Pressable>
  );
}
