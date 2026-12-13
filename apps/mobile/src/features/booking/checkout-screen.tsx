import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Banknote, Lock, Receipt } from 'lucide-react-native';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Button, Card, enterStep, GlassCard, Header, Label, LoadingState, MotionView, Screen, SectionCard, SelectRow, Text, TextButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { creditNote, errorMessage, pesoExact } from '@/lib/format';

import { useMoneyConfirmation } from '@/components/money-confirmation';
import { payMode, QrPay, usePayOptions } from '@/components/qr-pay';

import { FareBreakdown } from './fare-breakdown';
import { useT } from '@/lib/i18n';
import { usePayment } from '@kadao/ui/use-payment';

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
  const { paying, error, pay: runPay } = usePayment(errorMessage, t('Payment did not go through. You were not charged. Try again or use another method.'));
  const payOptions = usePayOptions();
  const confirmation = useMoneyConfirmation();

  if (!booking || credit === undefined) {
    return (
      <Screen header={<Header title={t("Checkout")} />}>
        <LoadingState label={t('Preparing checkout…')} />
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
  function submit(simulateFailure = false, creditOnly = false) {
    if (!booking) return;
    if (mode !== 'demo' && mode !== 'credit') return;
    confirmation.checkout({ amount: toPay, credit: creditApplied, recipient: prepaid ? t('Kadao collects the fare and pays your driver.') : t('Kadao collects the booking payment.'), demo: mode === 'demo' }, () => {
      void runPay(() => pay({ bookingId, method, simulateFailure, creditOnly }), () => router.replace({ pathname: '/tourist/booking/[bookingId]', params: { bookingId, paid: '1' } }));
    });
  }

  const feeName = prepaid ? 'ride' : booking.kind === 'tour' ? 'service fee' : 'booking fee';
  const usesCredit = creditNote(credit, creditApplied, `the ${feeName}`);

  return (
    <Screen
      header={<Header title={t("Checkout")} />}
      footer={mode === 'qr' ? undefined :
        <Box className="gap-2">
          {mode === 'unavailable' ? <Text className="text-sm text-danger">{t("Online payments are currently unavailable.")}</Text> : error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button
            title={mode === 'unavailable' ? t('Payment unavailable') : toPay === 0 ? t('Confirm with credit') : t('Pay {amount}', { amount: pesoExact(toPay) })}
            icon={<Lock size={16} color={colors.white} />}
            loading={paying || mode === 'loading'}
            disabled={mode === 'unavailable'}
            onPress={() => void submit(false, toPay === 0)}
          />
          {mode === 'demo' ? (
            <TextButton title={t("Demo: simulate a failed payment")} tone="muted" onPress={() => void submit(true)} />
          ) : null}
        </Box>
      }>
      <Box className="gap-5 px-6">
        <MotionView entering={enterStep(0)}>
          <GlassCard className="rounded-card-lg">
            <Box className="items-center gap-1 bg-primary-soft/60 p-5">
              <Text weight="semibold" className="text-xs uppercase tracking-widest text-primary">
                {t('Pay now')}
              </Text>
              <Text weight="extrabold" className="text-4xl tracking-tight">
                {pesoExact(toPay)}
              </Text>
              <Text className="text-center text-sm text-muted">{booking.destinationName}</Text>
            </Box>
          </GlassCard>
        </MotionView>

        <SectionCard Icon={Receipt} title={t('Payment summary')} index={1}>
          <FareBreakdown kind={booking.kind} prepaid={prepaid} fare={booking.quote.fare} bookingFee={booking.quote.bookingFee} total={booking.quote.total} creditApplied={creditApplied} note={false} />
        </SectionCard>

        {usesCredit ? (
          <Card className="bg-cream">
            <Text weight="bold" className="text-sm">{usesCredit}</Text>
            {toPay === 0 ? <Text className="mt-1 text-xs text-muted">{t("Nothing is charged to GCash or Maya.")}</Text> : null}
          </Card>
        ) : null}

        {mode === 'qr' ? <QrPay subject={{ kind: 'booking', id: bookingId }} amount={toPay} /> : null}

        {mode === 'demo' ? (<Box>
          <Label className="mb-3">{t('Pay with')}</Label>
          <Box className="gap-3">
            <SelectRow title="GCash" detail={t('Demo wallet')} icon={<WalletMark name="GCash" />} selected={method === 'gcash'} onPress={() => setMethod('gcash')} />
            <SelectRow title="Maya" detail={t('Demo wallet')} icon={<WalletMark name="Maya" />} selected={method === 'maya'} onPress={() => setMethod('maya')} />
          </Box>
        </Box>) : null}

        {prepaid ? null : (
          <Card className="flex-row items-center gap-4 bg-cream">
            <Banknote size={22} color={colors.success} />
            <Box className="flex-1">
              <Text weight="bold" className="text-sm">
                {t('{amount} cash to your driver', { amount: pesoExact(booking.quote.fare) })}
              </Text>
              <Text className="text-xs text-muted">{t('Pay this directly to the driver at the end of the trip.')}</Text>
            </Box>
          </Card>
        )}

        {mode === 'demo' ? (
          <Box className="flex-row items-center justify-center gap-2">
            <Lock size={12} color={colors.faint} />
            <Text className="text-xs text-faint">{t("Demo checkout · no real money is charged")}</Text>
          </Box>
        ) : null}
      </Box>
      {confirmation.dialog}
    </Screen>
  );
}

function WalletMark({ name }: { name: 'GCash' | 'Maya' }) {
  return (
    <Box className={cn('h-10 w-10 items-center justify-center rounded-xl', name === 'GCash' ? 'bg-primary' : 'bg-success')}>
      <Text weight="extrabold" className="text-sm text-white">{name[0]}</Text>
    </Box>
  );
}
