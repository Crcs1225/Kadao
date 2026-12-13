import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation } from 'convex/react';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Button, Card, ErrorText, Label, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** D-07: the driver asked for time past the cutoff. Nothing is charged unless the tourist confirms. */
export function OvertimeCard({ bookingId, overtime, cutoff }: { bookingId: Id<'bookings'>; overtime: { minutesPastCutoff: number; extraStop: string | null; amount: number; proposedAt: number }; cutoff: string }) {
  const t = useT();
  const confirmation = useMoneyConfirmation();
  const respond = useMutation(api.tours.respondOvertime);
  const [pending, setPending] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setPending(accept ? 'yes' : 'no');
    setError(null);
    // proposedAt: the server refuses the answer if the driver changed the request meanwhile.
    respond({ bookingId, proposedAt: overtime.proposedAt, accept })
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setPending(null));
  };
  return (
    <Card className="gap-3 border-warning">
      <Label>Your driver asks for extra time</Label>
      <Text weight="semibold">
        {overtime.minutesPastCutoff} min past the {cutoff} cutoff{overtime.extraStop ? `, with a stop at ${overtime.extraStop}` : ''}
      </Text>
      <Text weight="extrabold" className="text-2xl text-primary">
        {pesoExact(overtime.amount)} <Text className="text-sm text-muted">cash to your driver</Text>
      </Text>
      <Text className="text-xs text-muted">Per started hour plus the return fee for far spots. If you decline, nothing is added.</Text>
      <ErrorText>{error}</ErrorText>
      <Box className="flex-row gap-3">
        <Button title="Decline" variant="outline" className="flex-1" loading={pending === 'no'} disabled={pending !== null} onPress={() => answer(false)} />
        <Button title="Confirm" className="flex-1" loading={pending === 'yes'} disabled={pending !== null} onPress={() => confirmation.confirm({
          title: t('Accept overtime charges?'),
          message: t('You agree to pay your driver {amount} in cash at the end of the ride.', { amount: pesoExact(overtime.amount) }),
          confirmLabel: t('Accept charge'),
        }, () => answer(true))} />
      </Box>
      {confirmation.dialog}
    </Card>
  );
}
