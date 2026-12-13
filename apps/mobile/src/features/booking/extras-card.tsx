import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation } from 'convex/react';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Button, Card, ErrorText, Label, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** R-18: extras the driver asked for on a private ride. Nothing is owed unless the tourist confirms this exact amount. */
export function ExtrasCard({ bookingId, extras }: { bookingId: Id<'bookings'>; extras: { waitingMinutes: number; overtimeMinutes: number; extraKm: number; amount: number; proposedAt: number } }) {
  const confirmation = useMoneyConfirmation();
  const respond = useMutation(api.charterExtras.respond);
  const t = useT();
  const [pending, setPending] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setPending(accept ? 'yes' : 'no');
    setError(null);
    // proposedAt: the server refuses the answer if the driver changed the request meanwhile.
    respond({ bookingId, proposedAt: extras.proposedAt, accept })
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setPending(null));
  };
  return (
    <Card className="gap-3 border-warning">
      <Label>{t('Your driver asks for extras')}</Label>
      {extras.waitingMinutes > 0 ? <Text weight="semibold">{t('{minutes} min of waiting past the free time', { minutes: extras.waitingMinutes })}</Text> : null}
      {extras.overtimeMinutes > 0 ? <Text weight="semibold">{t('{minutes} min past your package', { minutes: extras.overtimeMinutes })}</Text> : null}
      {extras.extraKm > 0 ? <Text weight="semibold">{t('{km} km past the included distance', { km: extras.extraKm })}</Text> : null}
      <Text weight="extrabold" className="text-2xl text-primary">
        {pesoExact(extras.amount)} <Text className="text-sm text-muted">{t('cash to your driver')}</Text>
      </Text>
      <Text className="text-xs text-muted">{t('At the rates shown when you booked, per started hour or km. If you decline, nothing is added.')}</Text>
      <ErrorText>{error}</ErrorText>
      <Box className="flex-row gap-3">
        <Button title={t('Decline')} variant="outline" className="flex-1" loading={pending === 'no'} disabled={pending !== null} onPress={() => answer(false)} />
        <Button title={t('Confirm')} className="flex-1" loading={pending === 'yes'} disabled={pending !== null} onPress={() => confirmation.confirm({
          title: t('Accept extra charges?'),
          message: t('You agree to pay your driver {amount} in cash at the end of the ride.', { amount: pesoExact(extras.amount) }),
          confirmLabel: t('Accept charge'),
        }, () => answer(true))} />
      </Box>
      {confirmation.dialog}
    </Card>
  );
}
