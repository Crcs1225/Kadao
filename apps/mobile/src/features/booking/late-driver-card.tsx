import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation } from 'convex/react';
import { Clock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';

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
 * another driver (the fee stays paid) or cancel (the fee comes back as credit).
 */
export function LateDriverCard({ bookingId, lateAt }: { bookingId: Id<'bookings'>; lateAt: number }) {
  const now = useNow(10_000);
  const giveUp = useMutation(api.bookings.giveUpOnDriver);
  const [busy, setBusy] = useState<'rebook' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (now < lateAt) {
    return (
      <View className="flex-row items-center gap-2 px-1">
        <Clock size={14} color={colors.faint} />
        <Text className="flex-1 text-xs text-muted">{`Driver not here by ${timeLabel(lateAt)}? You can then ask for another driver.`}</Text>
      </View>
    );
  }

  const choose = (action: 'rebook' | 'cancel') => {
    setBusy(action);
    setError(null);
    giveUp({ bookingId, action })
      .then(({ credited }) => setDone(action === 'rebook' ? 'We are finding you another driver.' : `Cancelled. ${pesoExact(credited)} was added to your credit.`), (e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(null));
  };

  return (
    <Card className="gap-3 border-2 border-warning">
      <Text weight="bold" className="text-base">Your driver has not arrived</Text>
      <Text className="text-sm text-muted">{`They were expected by ${timeLabel(lateAt)}. Check the map first: if they are close, you can keep waiting.`}</Text>
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      {done ? <Text weight="semibold" className="text-sm text-success">{done}</Text> : (
        <>
          <Button title="Find another driver" loading={busy === 'rebook'} disabled={busy !== null} onPress={() => choose('rebook')} />
          <Button
            title="Cancel and get credit"
            variant="outline"
            loading={busy === 'cancel'}
            disabled={busy !== null}
            onPress={() => Alert.alert('Cancel this ride?', 'Your booking fee comes back as Kadao credit.', [
              { text: 'Keep waiting', style: 'cancel' },
              { text: 'Cancel ride', style: 'destructive', onPress: () => choose('cancel') },
            ])}
          />
        </>
      )}
    </Card>
  );
}
