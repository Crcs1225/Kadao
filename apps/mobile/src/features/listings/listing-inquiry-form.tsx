import { api } from '@kadao/backend/api';
import { addDays, type LeadListingKind } from '@kadao/core';
import { useMutation } from 'convex/react';
import { CheckCircle2, Send } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { BotCheck, useBotCheck } from '@/components/bot-check';
import { DateCalendarField } from '@/components/date-calendar';
import { TimeField } from '@/components/time-field';
import { Button, Card, Icon, InfoNote, LabeledInput, Stepper, Switch, Text, TextButton } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';
import { manilaToday } from '@/lib/time';

/**
 * Free listings (G-02, decided 2026-12-14): "Ask Kadao to contact them for you". Kadao passes the details on
 * (by email, or an admin by hand); the business then messages or calls the tourist.
 */
export function ListingInquiryForm({ kind, listingId, name }: { kind: LeadListingKind; listingId: string; name: string }) {
  const t = useT();
  const { tenantSlug } = useTenant();
  const submit = useMutation(api.listingInquiries.submit);
  const bot = useBotCheck('inquiry');
  const today = manilaToday();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState('');
  const [mobile, setMobile] = useState('');
  const [day, setDay] = useState('');
  const [nights, setNights] = useState(1);
  const [time, setTime] = useState('');
  const [guests, setGuests] = useState(2);
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <Card className="items-center gap-2">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-success-soft">
          <Icon as={CheckCircle2} className="h-8 w-8 text-success" />
        </View>
        <Text weight="bold" className="text-center text-lg">{t('Sent. Expect {name} to message or call you.', { name })}</Text>
        <Text className="text-center text-sm text-muted">{t('Kadao will pass your details to them. Keep your phone near you.')}</Text>
      </Card>
    );
  }

  if (!open) {
    return (
      <Card className="gap-3">
        <Text weight="bold" className="text-base">{t('Ask Kadao to contact them for you')}</Text>
        <Text className="text-sm text-muted">{t('Leave your name and number. Kadao passes them to {name}, and they message or call you.', { name })}</Text>
        <Button title={t('Send an inquiry')} icon={<Icon as={Send} size="sm" className="text-white" />} onPress={() => setOpen(true)} />
      </Card>
    );
  }

  const send = () => {
    setBusy(true);
    setError(null);
    bot.pass(mobile).then(() => submit({
      tenantSlug, kind, listingId, name: who, mobile, guests, message, consent, source: 'kadao_app', medium: 'app',
      ...(day ? { dateFrom: day, ...(kind === 'resort' ? { dateTo: addDays(day, nights) } : time ? { time } : {}) } : {}),
    })).then(() => setSent(true), (e: unknown) => setError(errorMessage(e))).finally(() => setBusy(false));
  };

  return (
    <Card className="gap-4">
      <Text weight="bold" className="text-base">{t('Ask {name} through Kadao', { name })}</Text>
      <LabeledInput label={t('Your name')} value={who} onChangeText={setWho} maxLength={80} autoComplete="name" />
      <LabeledInput label={t('Mobile number')} value={mobile} onChangeText={setMobile} keyboardType="phone-pad" autoComplete="tel" placeholder="09XX XXX XXXX" />
      <View>
        <DateCalendarField label={kind === 'resort' ? t('Check-in (optional)') : t('Date (optional)')} date={day} firstDate={today} lastDate={addDays(today, 365)} onSelect={setDay} />
        {day ? <View className="self-start"><TextButton title={t('Remove date')} tone="muted" onPress={() => { setDay(''); setTime(''); }} /></View> : null}
      </View>
      {day && kind === 'resort' ? (
        <View className="flex-row items-center justify-between">
          <Text weight="semibold" className="text-sm">{t('Nights')}</Text>
          <Stepper label={t('Nights')} value={nights} min={1} max={30} onChange={setNights} />
        </View>
      ) : null}
      {day && kind === 'restaurant' ? <TimeField label={t('Time (optional)')} value={time} initialTime="18:00" onSelect={setTime} /> : null}
      <View className="flex-row items-center justify-between">
        <Text weight="semibold" className="text-sm">{t('Guests')}</Text>
        <Stepper label={t('Guests')} value={guests} min={1} max={100} onChange={setGuests} />
      </View>
      <LabeledInput label={t('Message (optional)')} value={message} onChangeText={setMessage} multiline maxLength={600} />
      <View className="flex-row items-center gap-3">
        <Switch accessibilityLabel={t('Kadao may share these details with {name}.', { name })} value={consent} onValueChange={setConsent} />
        <Text className="flex-1 text-sm">{t('Kadao may share these details with {name}.', { name })}</Text>
      </View>
      <BotCheck {...bot.widget} />
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button title={t('Send inquiry')} disabled={!consent || !who.trim() || !mobile.trim()} loading={busy} onPress={send} />
      <Button title={t('Cancel')} variant="secondary" disabled={busy} onPress={() => setOpen(false)} />
      <Text className="text-xs text-muted">{t('Kadao keeps your inquiry for 180 days, then deletes it.')}</Text>
    </Card>
  );
}
