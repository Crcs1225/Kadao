import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { charterExtrasAmount } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation } from 'convex/react';
import { Clock } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Input, Label, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

type Extras = { amount: number; status: 'proposed' | 'confirmed' | 'declined' } | null;
type Rates = { waitingFreeMinutes: number | null; waitingPerHour: number | null; overtimePerHour: number | null; extraKm: number | null; includedKm: number | null };

/**
 * R-18: waiting past the free time (two-way), or overtime and extra km (day tours), at the rates saved with
 * the booking. It is cash to collect only after the passenger confirms this exact amount.
 */
export function ExtrasControls({ bookingId, tripType, extras, rates }: { bookingId: Id<'bookings'>; tripType: 'two_way' | 'half_day' | 'whole_day'; extras: Extras; rates: Rates }) {
  const propose = useMutation(api.charterExtras.propose);
  const t = useT();
  const twoWay = tripType === 'two_way';
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [km, setKm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (extras?.status === 'confirmed') {
    return (
      <View className="rounded-2xl bg-primary-soft p-3">
        <Text weight="bold" className="text-primary">{t('Extras confirmed: {amount} cash', { amount: pesoExact(extras.amount) })}</Text>
      </View>
    );
  }
  if (!open) {
    return (
      <View className="gap-2">
        {extras?.status === 'proposed' ? (
          <View className="gap-1 rounded-2xl bg-warning-soft p-3">
            <Text weight="bold" className="text-warning">{t('Waiting for the passenger to confirm {amount}', { amount: pesoExact(extras.amount) })}</Text>
            <Text className="text-xs text-muted">{t('Collect it only after they confirm in their app.')}</Text>
          </View>
        ) : null}
        {extras?.status === 'declined' ? <Text className="text-xs text-danger">{t('The passenger declined the extras. Collect nothing extra.')}</Text> : null}
        <Button
          title={extras?.status === 'proposed' ? t('Change the request') : twoWay ? t('Ask for waiting time') : t('Ask for overtime or extra km')}
          variant="outline"
          icon={<Clock size={16} color={colors.ink} />}
          onPress={() => setOpen(true)}
        />
      </View>
    );
  }

  const ask = { waitingMinutes: twoWay ? minutes : 0, overtimeMinutes: twoWay ? 0 : minutes, extraKm: twoWay ? 0 : Number(km.replace(',', '.') || 0) };
  let amount: number | null = null;
  try {
    amount = charterExtrasAmount({ tripType, waitingPerHour: rates.waitingPerHour ?? 0, overtimePerHour: rates.overtimePerHour ?? 0, extraKm: rates.extraKm ?? 0 }, ask);
  } catch {
    // Nothing to ask for yet, or out of range: the button stays off.
  }
  const choices = twoWay ? [60, 120, 180, 240] : [0, 60, 120, 180];

  return (
    <View className="gap-3 rounded-2xl border border-line p-3">
      <Label>{twoWay ? t('Waiting past the free {minutes} min', { minutes: rates.waitingFreeMinutes ?? 0 }) : t('Time past the package')}</Label>
      <View className="flex-row flex-wrap gap-2">
        {choices.map((m) => <Chip key={m} label={m === 0 ? t('None') : t('{hours} h', { hours: m / 60 })} selected={m === minutes} onPress={() => setMinutes(m)} />)}
      </View>
      <Text className="text-xs text-muted">{t('{amount} per started hour', { amount: pesoExact((twoWay ? rates.waitingPerHour : rates.overtimePerHour) ?? 0) })}</Text>
      {twoWay ? null : (
        <>
          <Input placeholder={t('Km past the included {km} km', { km: rates.includedKm ?? 0 })} accessibilityLabel={t('Km past the included {km} km', { km: rates.includedKm ?? 0 })} keyboardType="decimal-pad" maxLength={5} value={km} onChangeText={setKm} />
          <Text className="text-xs text-muted">{t('{amount} per started km', { amount: pesoExact(rates.extraKm ?? 0) })}</Text>
        </>
      )}
      {amount !== null ? <Text weight="bold">{t('The passenger is asked for {amount} in cash.', { amount: pesoExact(amount) })}</Text> : null}
      {error ? <Text accessibilityRole="alert" className="text-sm text-danger">{error}</Text> : null}
      <View className="flex-row gap-2">
        <Button title={t('Cancel')} variant="ghost" className="flex-1" disabled={pending} onPress={() => setOpen(false)} />
        <Button
          title={t('Ask the passenger')}
          className="flex-1"
          loading={pending}
          disabled={amount === null}
          onPress={() => {
            setPending(true);
            setError(null);
            propose({ bookingId, ...ask })
              .then(() => setOpen(false))
              .catch((e: unknown) => setError(errorMessage(e)))
              .finally(() => setPending(false));
          }}
        />
      </View>
    </View>
  );
}
