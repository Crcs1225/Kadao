import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { extrasForm, extrasRequest, extrasStep, OVERTIME_CHOICES, overtimeStep, type AskStep, type ExtrasRates, type ExtrasTrip } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useSubmit } from '@kadao/ui/use-submit';
import { useMutation } from 'convex/react';
import { Clock, MapPin } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Button, Chip, ErrorText, Input, Label, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** Draws the steps of asking the passenger for more cash; the words and rules are in packages/core driverDay.ts. */
function AskCard({ step, open, onOpen, children }: { step: AskStep; open: boolean; onOpen: () => void; children: ReactNode }) {
  if (step.confirmed !== null) {
    return (
      <Box className="rounded-2xl bg-primary-soft p-3">
        <Text weight="bold" className="text-primary">{step.confirmed}</Text>
      </Box>
    );
  }
  if (open) return <Box className="gap-3 rounded-2xl border border-line p-3">{children}</Box>;
  return (
    <Box className="gap-2">
      {step.waiting ? (
        <Box className="gap-1 rounded-2xl bg-warning-soft p-3">
          <Text weight="bold" className="text-warning">{step.waiting.title}</Text>
          <Text className="text-xs text-muted">{step.waiting.note}</Text>
        </Box>
      ) : null}
      {step.declined ? <Text className="text-xs text-danger">{step.declined}</Text> : null}
      <Button title={step.ask} variant="outline" icon={<Clock size={16} color={colors.ink} />} onPress={onOpen} />
    </Box>
  );
}

/** D-07: add time past the cutoff (optionally one more stop). The tourist must confirm it in their app. */
export function OvertimeControls({ bookingId, overtime, cutoff }: { bookingId: Id<'bookings'>; overtime: Parameters<typeof overtimeStep>[0]; cutoff: string }) {
  const propose = useMutation(api.tours.proposeOvertime);
  const t = useT();
  const { pending, error, run } = useSubmit(errorMessage);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [stop, setStop] = useState('');
  const send = async () => {
    if (await run('ask', () => propose({ bookingId, minutesPastCutoff: minutes, extraStop: stop.trim() || null }))) setOpen(false);
  };
  return (
    <AskCard step={overtimeStep(overtime, cutoff, t)} open={open} onOpen={() => setOpen(true)}>
      <Label>{t('Minutes past {cutoff}', { cutoff })}</Label>
      <Box className="flex-row flex-wrap gap-2">
        {OVERTIME_CHOICES.map((m) => <Chip key={m} label={`${m} min`} selected={m === minutes} onPress={() => setMinutes(m)} />)}
      </Box>
      <Input icon={<MapPin size={18} color={colors.faint} />} placeholder={t('Extra stop (optional)')} value={stop} onChangeText={setStop} maxLength={80} />
      <ErrorText>{error}</ErrorText>
      <Box className="flex-row gap-2">
        <Button title={t('Cancel')} variant="ghost" className="flex-1" disabled={pending} onPress={() => setOpen(false)} />
        <Button title={t('Ask the tourist')} className="flex-1" loading={pending} onPress={() => void send()} />
      </Box>
    </AskCard>
  );
}

/**
 * R-18: waiting past the free time (two-way), or overtime and extra km (day tours), at the rates saved with
 * the booking. It is cash to collect only after the passenger confirms this exact amount.
 */
export function ExtrasControls({ bookingId, tripType, extras, rates }: { bookingId: Id<'bookings'>; tripType: ExtrasTrip; extras: Parameters<typeof extrasStep>[0]; rates: ExtrasRates }) {
  const propose = useMutation(api.charterExtras.propose);
  const t = useT();
  const { pending, error, run } = useSubmit(errorMessage);
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [km, setKm] = useState('');
  const form = extrasForm(tripType, rates, t);
  const { ask, amount } = extrasRequest(tripType, rates, minutes, km);
  const send = async () => {
    if (await run('ask', () => propose({ bookingId, ...ask }))) setOpen(false);
  };
  return (
    <AskCard step={extrasStep(extras, tripType, t)} open={open} onOpen={() => setOpen(true)}>
      <Label>{form.time}</Label>
      <Box className="flex-row flex-wrap gap-2">
        {form.choices.map((c) => <Chip key={c.minutes} label={c.label} selected={c.minutes === minutes} onPress={() => setMinutes(c.minutes)} />)}
      </Box>
      <Text className="text-xs text-muted">{form.timeRate}</Text>
      {form.km ? (
        <>
          <Input placeholder={form.km.label} accessibilityLabel={form.km.label} keyboardType="decimal-pad" maxLength={5} value={km} onChangeText={setKm} />
          <Text className="text-xs text-muted">{form.km.rate}</Text>
        </>
      ) : null}
      {amount !== null ? <Text weight="bold">{t('The passenger is asked for {amount} in cash.', { amount: pesoExact(amount) })}</Text> : null}
      <ErrorText>{error}</ErrorText>
      <Box className="flex-row gap-2">
        <Button title={t('Cancel')} variant="ghost" className="flex-1" disabled={pending} onPress={() => setOpen(false)} />
        <Button title={t('Send request')} className="flex-1" loading={pending} disabled={amount === null} onPress={() => void send()} />
      </Box>
    </AskCard>
  );
}
