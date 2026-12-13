import { api } from '@kadao/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { Check, HeartHandshake, MapPin, UserRound } from 'lucide-react-native';
import { useRef, useState } from 'react';

import { Button, DatePicker, EmptyState, Header, LabeledInput, Loading, Screen, SectionCard, Text, TextButton } from '@/components/ui';
import { Alert, AlertText, Box, Card, HStack, Icon, VStack } from '@/components/ui/gluestack';
import { errorMessage } from '@/lib/format';
import { manilaToday } from '@/lib/time';

import { AlertEmail } from './alert-email';
import { ProfilePhoto } from './profile-photo';

type Form = {
  name: string; phone: string; birthday: string;
  street: string; city: string; province: string;
  contactName: string; relationship: string; contactPhone: string;
};
const FIELD_HELP: Record<string, string> = {
  name: 'Enter your name (2 to 80 letters).',
  phone: 'Enter a Philippine mobile number, e.g. 0917 123 4567.',
  birthday: 'Choose your birthday (13 or older).',
  address: 'Enter the city and province.',
  emergencyContact: "Enter the contact's name and Philippine mobile number.",
};

/** The youngest age allowed is 13. */
const YEARS = Array.from({ length: 90 }, (_, i) => Number(manilaToday().slice(0, 4)) - 13 - i);

/** Photo, name, mobile, birthday, address and the emergency contact Kadao calls after an SOS. */
export function AccountScreen() {
  const details = useQuery(api.me.details, {});
  if (details === undefined) return <Screen header={<Header title="Account details" />}><Loading /></Screen>;
  if (details === null) return (
    <Screen header={<Header title="Account details" />}>
      <EmptyState title="Account details unavailable" body="Sign in to view and edit your details." />
    </Screen>
  );
  return (
    <AccountForm initial={{
      name: details.name, phone: details.phone ?? '', birthday: details.birthday ?? '',
      street: details.address?.street ?? '', city: details.address?.city ?? '', province: details.address?.province ?? '',
      contactName: details.emergencyContact?.name ?? '', relationship: details.emergencyContact?.relationship ?? '', contactPhone: details.emergencyContact?.phone ?? '',
    }} />
  );
}

function AccountForm({ initial }: { initial: Form }) {
  const save = useMutation(api.me.updateDetails);
  const [form, setForm] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const pending = useRef(false);
  const set = (key: keyof Form, problem: string = key) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setProblems((current) => current.filter((item) => item !== problem));
    setError(null);
    setSaved(false);
  };
  const issue = (key: string) => problems.includes(key) ? FIELD_HELP[key] : undefined;

  async function submit() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setSaved(false);
    setError(null);
    setProblems([]);
    try {
      await save({
        name: form.name, phone: form.phone, birthday: form.birthday.trim() || null,
        address: form.city || form.province || form.street ? { street: form.street, city: form.city, province: form.province } : null,
        emergencyContact: form.contactName || form.contactPhone || form.relationship ? { name: form.contactName, relationship: form.relationship, phone: form.contactPhone } : null,
      });
      setSaved(true);
    } catch (e) {
      const fields = e instanceof ConvexError && typeof e.data === 'object' && e.data && 'fields' in e.data ? (e.data as { fields: string[] }).fields : null;
      if (fields) setProblems(fields);
      else setError(errorMessage(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen header={<Header title="Account details" />} footer={
      <VStack className="w-full max-w-[560px] self-center gap-2">
        {saved ? (
          <Alert action="success" accessibilityLiveRegion="polite">
            <Icon as={Check} size="sm" className="text-success" />
            <AlertText>Your account details were saved.</AlertText>
          </Alert>
        ) : null}
        <Button title={saved ? 'Saved' : 'Save details'} loading={busy} disabled={saved} onPress={() => void submit()} />
      </VStack>
    }>
      <VStack className="w-full max-w-[600px] self-center gap-4 px-6">
        <Card size="sm">
          <HStack className="items-center gap-4">
            <ProfilePhoto name={form.name} size={68} />
            <VStack className="min-w-0 flex-1 gap-1">
              <Text weight="bold" className="text-lg" numberOfLines={2}>{form.name.trim() || 'Your profile'}</Text>
              <Text className="text-sm text-muted">Tap your photo to change it.</Text>
            </VStack>
          </HStack>
        </Card>
        <SectionCard Icon={UserRound} title="Personal details">
          <VStack className="gap-4">
            <LabeledInput label="Full name" value={form.name} onChangeText={set('name')} autoComplete="name" autoCapitalize="words" editable={!busy} error={issue('name')} />
            <LabeledInput label="Mobile number" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" autoComplete="tel" editable={!busy} error={issue('phone')} />
            <VStack className="gap-2" pointerEvents={busy ? 'none' : 'auto'}>
              <DatePicker label="Birthday (optional)" value={form.birthday} years={YEARS} onChange={set('birthday')} />
              {issue('birthday') ? <Text accessibilityLiveRegion="polite" className="text-sm text-danger">{issue('birthday')}</Text> : null}
              {form.birthday ? <Box className="self-start"><TextButton title="Remove birthday" tone="muted" disabled={busy} onPress={() => set('birthday')('')} /></Box> : null}
            </VStack>
          </VStack>
        </SectionCard>
        <SectionCard Icon={MapPin} title="Home address">
          <VStack className="gap-4">
            <Text className="text-sm text-muted">Optional. If you add an address, include your city or town and province.</Text>
            <LabeledInput label="Street" value={form.street} onChangeText={set('street', 'address')} editable={!busy} />
            <LabeledInput label="City or town" value={form.city} onChangeText={set('city', 'address')} editable={!busy} error={issue('address')} />
            <LabeledInput label="Province" value={form.province} onChangeText={set('province', 'address')} editable={!busy} />
          </VStack>
        </SectionCard>
        <SectionCard Icon={HeartHandshake} title="Emergency contact">
          <VStack className="gap-4">
            <Text className="text-sm text-muted">Kadao can call this person after you press SOS.</Text>
            <LabeledInput label="Contact name" value={form.contactName} onChangeText={set('contactName', 'emergencyContact')} autoCapitalize="words" editable={!busy} />
            <LabeledInput label="Relationship" placeholder="For example, sister" value={form.relationship} onChangeText={set('relationship', 'emergencyContact')} editable={!busy} />
            <LabeledInput label="Contact mobile number" value={form.contactPhone} onChangeText={set('contactPhone', 'emergencyContact')} keyboardType="phone-pad" editable={!busy} error={issue('emergencyContact')} />
          </VStack>
        </SectionCard>
        {error || problems.some((problem) => !FIELD_HELP[problem]) ? (
          <Alert action="error" accessibilityLiveRegion="polite"><AlertText>{error ?? 'Check your account details and try again.'}</AlertText></Alert>
        ) : null}
        <AlertEmail card />
      </VStack>
    </Screen>
  );
}
