import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Header, Input, Label, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

type Form = {
  name: string; phone: string; birthday: string;
  street: string; city: string; province: string;
  contactName: string; relationship: string; contactPhone: string;
};
const FIELD_HELP: Record<string, string> = {
  name: 'Enter your name (2 to 80 letters).',
  phone: 'Enter a Philippine mobile number, e.g. 0917 123 4567.',
  birthday: 'Enter your birthday as YYYY-MM-DD (13 or older).',
  address: 'Enter the city and province.',
  emergencyContact: "Enter the contact's name and Philippine mobile number.",
};

/** Name, mobile, birthday, address and the emergency contact Kadao calls after an SOS. */
export function AccountScreen() {
  const details = useQuery(api.me.details, {});
  if (!details) return <Screen header={<Header title="Account details" />}><ActivityIndicator className="mt-10" color={colors.primary} /></Screen>;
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
  const set = (k: keyof Form) => (v: string) => { setForm({ ...form, [k]: v }); setSaved(false); };

  async function submit() {
    setBusy(true);
    setError(null);
    setProblems([]);
    try {
      await save({
        name: form.name, phone: form.phone, birthday: form.birthday.trim() || null,
        address: form.city || form.province || form.street ? { street: form.street, city: form.city, province: form.province } : null,
        emergencyContact: form.contactName || form.contactPhone ? { name: form.contactName, relationship: form.relationship, phone: form.contactPhone } : null,
      });
      setSaved(true);
    } catch (e) {
      const fields = e instanceof ConvexError && typeof e.data === 'object' && e.data && 'fields' in e.data ? (e.data as { fields: string[] }).fields : null;
      if (fields) setProblems(fields);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<Header title="Account details" />} footer={<Button title={saved ? 'Saved' : 'Save details'} loading={busy} onPress={() => void submit()} />}>
      <View className="gap-3 px-6">
        <Label>You</Label>
        <Input placeholder="Full name" value={form.name} onChangeText={set('name')} accessibilityLabel="Full name" />
        <Input placeholder="Mobile number" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" accessibilityLabel="Mobile number" />
        <Input placeholder="Birthday (YYYY-MM-DD, optional)" value={form.birthday} onChangeText={set('birthday')} accessibilityLabel="Birthday" />
        <Label className="mt-3">Home address (optional)</Label>
        <Input placeholder="Street" value={form.street} onChangeText={set('street')} accessibilityLabel="Street" />
        <Input placeholder="City" value={form.city} onChangeText={set('city')} accessibilityLabel="City" />
        <Input placeholder="Province" value={form.province} onChangeText={set('province')} accessibilityLabel="Province" />
        <Label className="mt-3">Emergency contact</Label>
        <Text className="text-xs text-muted">Kadao calls this person after you press SOS.</Text>
        <Input placeholder="Name" value={form.contactName} onChangeText={set('contactName')} accessibilityLabel="Emergency contact name" />
        <Input placeholder="Relationship (e.g. sister)" value={form.relationship} onChangeText={set('relationship')} accessibilityLabel="Relationship" />
        <Input placeholder="Mobile number" value={form.contactPhone} onChangeText={set('contactPhone')} keyboardType="phone-pad" accessibilityLabel="Emergency contact mobile number" />
        {problems.map((p) => <Text key={p} className="text-sm text-danger">{FIELD_HELP[p] ?? 'Check your details.'}</Text>)}
        {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      </View>
    </Screen>
  );
}
