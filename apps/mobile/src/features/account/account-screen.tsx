import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useAction, useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Home, ShieldAlert, UserRound, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Card, Header, InfoNote, Input, ListSkeleton, Screen, Text, useNotify } from '@/components/ui';
import { errorMessage } from '@/lib/format';

type Form = {
  name: string;
  phone: string;
  birthday: string;
  street: string;
  city: string;
  province: string;
  contactName: string;
  relationship: string;
  contactPhone: string;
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
  if (!details)
    return (
      <Screen header={<Header title="Account details" />}>
        <View className="px-6">
          <ListSkeleton />
        </View>
      </Screen>
    );
  return (
    <AccountForm
      photoUrl={details.photoUrl}
      initial={{
        name: details.name,
        phone: details.phone ?? '',
        birthday: details.birthday ?? '',
        street: details.address?.street ?? '',
        city: details.address?.city ?? '',
        province: details.address?.province ?? '',
        contactName: details.emergencyContact?.name ?? '',
        relationship: details.emergencyContact?.relationship ?? '',
        contactPhone: details.emergencyContact?.phone ?? '',
      }}
    />
  );
}

function AccountForm({ initial, photoUrl }: { initial: Form; photoUrl: string | null }) {
  const save = useMutation(api.me.updateDetails);
  const [form, setForm] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const notify = useNotify();
  const set = (k: keyof Form) => (v: string) => {
    setForm({ ...form, [k]: v });
    setSaved(false);
  };

  async function submit() {
    setBusy(true);
    setError(null);
    setProblems([]);
    try {
      await save({
        name: form.name,
        phone: form.phone,
        birthday: form.birthday.trim() || null,
        address: form.city || form.province || form.street ? { street: form.street, city: form.city, province: form.province } : null,
        emergencyContact: form.contactName || form.contactPhone ? { name: form.contactName, relationship: form.relationship, phone: form.contactPhone } : null,
      });
      setSaved(true);
      notify.success('Details saved', 'Your account details are up to date.');
    } catch (e) {
      const fields = e instanceof ConvexError && typeof e.data === 'object' && e.data && 'fields' in e.data ? (e.data as { fields: string[] }).fields : null;
      if (fields) setProblems(fields);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<Header title="Account details" />}
      footer={<Button title={saved ? 'Saved' : 'Save details'} loading={busy} onPress={() => void submit()} />}>
      <View className="gap-5 px-6">
        <ProfilePhoto name={form.name} photoUrl={photoUrl} />
        <FormSection Icon={UserRound} title="You" index={0}>
          <Input placeholder="Full name" value={form.name} onChangeText={set('name')} accessibilityLabel="Full name" />
          <Input placeholder="Mobile number" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" accessibilityLabel="Mobile number" />
          <Input placeholder="Birthday (YYYY-MM-DD, optional)" value={form.birthday} onChangeText={set('birthday')} accessibilityLabel="Birthday" />
        </FormSection>
        <FormSection Icon={Home} title="Home address" hint="Optional" index={1}>
          <Input placeholder="Street" value={form.street} onChangeText={set('street')} accessibilityLabel="Street" />
          <Input placeholder="City" value={form.city} onChangeText={set('city')} accessibilityLabel="City" />
          <Input placeholder="Province" value={form.province} onChangeText={set('province')} accessibilityLabel="Province" />
        </FormSection>
        <FormSection Icon={ShieldAlert} title="Emergency contact" index={2}>
          <InfoNote tone="warning">Kadao calls this person after you press SOS.</InfoNote>
          <Input placeholder="Name" value={form.contactName} onChangeText={set('contactName')} accessibilityLabel="Emergency contact name" />
          <Input placeholder="Relationship (e.g. sister)" value={form.relationship} onChangeText={set('relationship')} accessibilityLabel="Relationship" />
          <Input
            placeholder="Mobile number"
            value={form.contactPhone}
            onChangeText={set('contactPhone')}
            keyboardType="phone-pad"
            accessibilityLabel="Emergency contact mobile number"
          />
        </FormSection>
        {problems.map((p) => (
          <InfoNote key={p} tone="error">
            {FIELD_HELP[p] ?? 'Check your details.'}
          </InfoNote>
        ))}
        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      </View>
    </Screen>
  );
}

function ProfilePhoto({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  const upload = useAction(api.media.upload);
  const setPhoto = useMutation(api.me.setPhoto);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(remove: boolean) {
    setSaving(true);
    setError(null);
    try {
      if (remove) {
        await setPhoto({ photoId: null });
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.68 });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      const bytes = await (await fetch(asset.uri)).arrayBuffer();
      if (bytes.byteLength > 5 * 1024 * 1024) {
        setError('Choose a photo smaller than 5 MB.');
        return;
      }
      const photoId = await upload({ purpose: 'profile_photo', bytes, mime: asset.mimeType ?? 'image/jpeg' });
      await setPhoto({ photoId });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormSection Icon={Camera} title="Profile photo" index={0}>
      <Avatar name={name} photoUrl={photoUrl} size={76} />
      <Button title={photoUrl ? 'Change photo' : 'Choose photo'} variant="outline" loading={saving} onPress={() => void change(false)} />
      {photoUrl ? <Button title="Remove photo" variant="ghost" disabled={saving} onPress={() => void change(true)} /> : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
    </FormSection>
  );
}

/** Titled card with an icon tile, holding a group of fields. */
function FormSection({ Icon, title, hint, index, children }: { Icon: LucideIcon; title: string; hint?: string; index: number; children: ReactNode }) {
  return (
    <Card index={index} className="gap-3">
      <View className="mb-1 flex-row items-center gap-3">
        <View className="h-9 w-9 items-center justify-center rounded-input bg-primary-soft">
          <Icon size={18} color={colors.primary} />
        </View>
        <Text weight="bold" className="flex-1 text-base">
          {title}
        </Text>
        {hint ? <Text className="text-xs text-faint">{hint}</Text> : null}
      </View>
      {children}
    </Card>
  );
}
