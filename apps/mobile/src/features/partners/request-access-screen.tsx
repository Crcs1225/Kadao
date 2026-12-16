import { api } from '@kadao/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { CheckCircle2, Handshake, UserRound } from 'lucide-react-native';
import { useState } from 'react';

import { BotCheck, useBotCheck } from '@/components/bot-check';
import { Button, Chip, ErrorText, Header, LabeledInput, Screen, SectionCard, Text } from '@/components/ui';
import { HStack, VStack } from '@/components/ui/gluestack';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';

const KINDS = [
  { value: 'driver', label: 'Driver (tricycle)' },
  { value: 'boat', label: 'Boat operator' },
  { value: 'guide', label: 'Tour guide' },
  { value: 'resort', label: 'Resort or stay' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'rental', label: 'Vehicle rental (self-drive)' },
  { value: 'entertainment', label: 'Band or entertainer / events' },
  { value: 'other', label: 'Other business' },
] as const;
type Kind = (typeof KINDS)[number]['value'];

/**
 * Request access (decided 2026-12-13): only tourists sign up themselves. Drivers, boat operators, guides and
 * businesses send this form, signed in or not; Kadao calls them back and invites them or sets up their account.
 */
export function RequestAccessScreen() {
  const t = useT();
  const { tenantSlug } = useTenant();
  const me = useQuery(api.me.details, {});
  const submit = useMutation(api.partnerLeads.submit);
  const bot = useBotCheck('request_access');
  const [kind, setKind] = useState<Kind>('driver');
  const [name, setName] = useState<string>();
  const [phone, setPhone] = useState<string>();
  const [email, setEmail] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<null | { already: boolean }>(null);
  // Filled in from the account when signed in, until the person types.
  const nameValue = name ?? me?.name ?? '';
  const phoneValue = phone ?? me?.phone ?? '';

  async function send() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await bot.pass(phoneValue);
      setSent(await submit({
        tenantSlug, kind, name: nameValue, phone: phoneValue, message,
        ...(email.trim() ? { email } : {}), ...(businessName.trim() ? { businessName } : {}),
      }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  const header = <Header title={t('Work with Kadao')} />;
  if (sent) {
    return (
      <Screen header={header} className="px-6">
        <SectionCard Icon={CheckCircle2} title={t(sent.already ? 'We already have your request.' : 'Request sent. Thank you!')}>
          <Text className="text-sm">{t("Kadao will call or text you soon to set up your account. You don't need to sign up yourself.")}</Text>
          <Button title={t('Done')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </SectionCard>
      </Screen>
    );
  }
  return (
    <Screen header={header} footer={
      <VStack className="w-full max-w-[592px] self-center gap-2">
        <BotCheck {...bot.widget} />
        <ErrorText>{error}</ErrorText>
        <Button title={t('Request access')} loading={pending} disabled={nameValue.trim().length < 2 || phoneValue.trim().length < 11} onPress={() => void send()} />
      </VStack>
    }>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-6">
        <SectionCard Icon={Handshake} title={t('Drive, guide or list your place')}>
          <Text className="text-sm text-muted">{t('Drivers, boat operators, guides and businesses do not sign up themselves. Send this request and Kadao calls you back to set up your account.')}</Text>
          <Text weight="semibold" className="text-sm">{t('I want to join as')}</Text>
          <HStack className="flex-wrap gap-2">
            {KINDS.map((k) => <Chip key={k.value} label={t(k.label)} selected={kind === k.value} onPress={() => setKind(k.value)} />)}
          </HStack>
        </SectionCard>
        <SectionCard Icon={UserRound} title={t('Your details')}>
          <LabeledInput label={t('Your name')} autoComplete="name" maxLength={80} value={nameValue} onChangeText={setName} />
          <LabeledInput label={t('Mobile number')} placeholder={t('09XX XXX XXXX')} keyboardType="phone-pad" autoComplete="tel" value={phoneValue} onChangeText={setPhone} />
          <LabeledInput label={t('Email (optional, for your invite)')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={setEmail} />
          <LabeledInput label={t(kind === 'boat' ? 'Boat name (optional)' : 'Business name (optional)')} maxLength={120} value={businessName} onChangeText={setBusinessName} />
          <LabeledInput label={t('Tell us a little (optional)')} multiline maxLength={1500} value={message} onChangeText={setMessage}
            placeholder={t('Where you operate, your vehicle or place, the best time to call.')} />
          <Text className="text-xs text-muted">{t('We use these details only to contact you about working with Kadao.')}</Text>
        </SectionCard>
      </VStack>
    </Screen>
  );
}
