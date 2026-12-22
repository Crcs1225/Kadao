import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation } from 'convex/react';
import { Clock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Button, Card, ErrorText, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';

const timeLabel = (at: number) => new Date(at).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/**
 * P1-10: the assigned driver has not arrived by the expected time plus grace. The tourist chooses:
 * another driver (the fee stays paid) or cancel (the fee goes back to how it was paid).
 */
export function LateDriverCard({ bookingId, lateAt, arrived }: { bookingId: Id<'bookings'>; lateAt: number; /** The driver says they are there: no hint about waiting, but the choice stays once it is late, in case they are not. */ arrived: boolean }) {
  const t = useT();
  const now = useNow(10_000);
  const giveUp = useMutation(api.bookings.giveUpOnDriver);
  const [busy, setBusy] = useState<'rebook' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (now < lateAt) {
    if (arrived) return null;
    return (
      <Box className="flex-row items-center gap-2 px-1">
        <Clock size={14} color={colors.faint} />
        <Text className="flex-1 text-xs text-muted">{t('Driver not here by {time}? You can then ask for another driver.', { time: timeLabel(lateAt) })}</Text>
      </Box>
    );
  }

  const choose = (action: 'rebook' | 'cancel') => {
    setBusy(action);
    setError(null);
    giveUp({ bookingId, action })
      .then((r) => setDone(action === 'rebook' ? t('We are finding you another driver. What you paid stays the same.') : `${t('Booking cancelled.')} ${r.message}`), (e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(null));
  };

  return (
    <Card className="gap-3 border-2 border-warning">
      <Text weight="bold" className="text-base">{t('Your driver has not arrived')}</Text>
      <Text className="text-sm text-muted">{t('They were expected by {time}. Check the map first: if they are close, you can keep waiting.', { time: timeLabel(lateAt) })}</Text>
      <ErrorText>{error}</ErrorText>
      {done ? <Text weight="semibold" className="text-sm text-success">{done}</Text> : (
        <>
          <Button title={t('Find another driver')} loading={busy === 'rebook'} disabled={busy !== null} onPress={() => choose('rebook')} />
          <Button
            title={t('Cancel and get a refund')}
            variant="outline"
            loading={busy === 'cancel'}
            disabled={busy !== null}
            onPress={() => Alert.alert(t('Cancel this ride?'), t('Everything you paid goes back to how you paid it.'), [
              { text: t('Keep waiting'), style: 'cancel' },
              { text: t('Cancel ride'), style: 'destructive', onPress: () => choose('cancel') },
            ])}
          />
        </>
      )}
    </Card>
  );
}
