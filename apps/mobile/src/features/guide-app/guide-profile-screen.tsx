import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { parseOptionalPesos, parsePesos } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { BadgeCheck, MessageSquareQuote, Star, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { Badge, Button, Icon, InfoNote, Input, LargeTitleScreen, LoadingState, SectionCard, SummaryRow, Text, useNotify } from '@/components/ui';
import { errorMessage, shortDateTime } from '@/lib/format';
import { manilaToday } from '@/lib/time';

import { toPesos, type GuideDashboard } from './shared';

/** Guide app, Profile: bio, specialties and rates; LGU certificate; reviews with replies. */
export function GuideProfileScreen() {
  const d = useQuery(api.guides.dashboard, { onDate: manilaToday() });
  if (!d) return <LargeTitleScreen title="Profile"><LoadingState /></LargeTitleScreen>;
  return (
    <LargeTitleScreen title="Profile" subtitle={d.specialties.join(' · ') || 'Local guide'}>
      <View className="gap-5 px-6 pt-2">
        <ProfileEditor key={`${d.bio}|${d.specialties.join()}|${JSON.stringify(d.rates)}`} d={d} />
        <Certificate d={d} />
        <SectionCard Icon={MessageSquareQuote} title="Reviews" tone="accent" hint={d.ratingCount ? `${d.rating.toFixed(1)} ★` : undefined} index={3}>
          {d.reviews.length === 0 ? <Text className="text-sm text-muted">Ratings from completed tours appear here.</Text> : null}
          {d.reviews.map((r) => (
            <ReviewRow key={r._id} r={r} />
          ))}
        </SectionCard>
      </View>
    </LargeTitleScreen>
  );
}

function ProfileEditor({ d }: { d: GuideDashboard }) {
  const update = useMutation(api.guides.updateProfile);
  const notify = useNotify();
  const [form, setForm] = useState({
    bio: d.bio,
    specialties: d.specialties.join(', '),
    hourly: toPesos(d.rates.hourly),
    photoAddOn: toPesos(d.rates.photoAddOn),
    fullDayPackage: toPesos(d.rates.fullDayPackage),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const save = () => {
    if (busy) return;
    const hourly = parsePesos(form.hourly);
    if (hourly === null) return setError('Enter your hourly rate, for example 350 or 350.50.');
    const photoAddOn = parseOptionalPesos(form.photoAddOn);
    const fullDayPackage = parseOptionalPesos(form.fullDayPackage);
    if (photoAddOn === undefined || fullDayPackage === undefined) return setError('Enter prices as numbers, for example 350 or 350.50, or leave them blank.');
    setBusy(true);
    setError(null);
    update({
      bio: form.bio,
      specialties: form.specialties.split(',').map((s) => s.trim()).filter(Boolean),
      rates: { hourly, photoAddOn, fullDayPackage },
    })
      .then(() => notify.success('Profile saved'))
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(false));
  };
  return (
    <SectionCard Icon={UserRound} title="About you and rates" index={1}>
      <TextInput
        value={form.bio}
        onChangeText={(bio) => set({ bio })}
        maxLength={500}
        multiline
        placeholder="About you"
        placeholderTextColor={colors.faint}
        accessibilityLabel="About you"
        className="min-h-24 rounded-field bg-cream p-4 font-sans text-base text-ink"
        textAlignVertical="top"
      />
      <Input placeholder="Specialties, comma-separated (up to 5)" value={form.specialties} onChangeText={(specialties) => set({ specialties })} accessibilityLabel="Specialties" />
      <Input placeholder="Guiding per hour (₱)" keyboardType="decimal-pad" value={form.hourly} onChangeText={(hourly) => set({ hourly })} accessibilityLabel="Guiding per hour in pesos" />
      <Input placeholder="Photographer add-on per tour (₱, optional)" keyboardType="decimal-pad" value={form.photoAddOn} onChangeText={(photoAddOn) => set({ photoAddOn })} accessibilityLabel="Photographer add-on in pesos" />
      <Input placeholder="Full-day package (₱, optional)" keyboardType="decimal-pad" value={form.fullDayPackage} onChangeText={(fullDayPackage) => set({ fullDayPackage })} accessibilityLabel="Full-day package in pesos" />
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button title="Save profile" loading={busy} onPress={save} />
    </SectionCard>
  );
}

function Certificate({ d }: { d: GuideDashboard }) {
  const submit = useMutation(api.guides.submitCertificate);
  const notify = useNotify();
  const [number, setNumber] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = d.status === 'approved' ? (d.certificateValid ? 'Verified by the admin' : 'Expired') : d.status === 'pending' ? 'Waiting for the admin' : d.status;
  return (
    <SectionCard Icon={BadgeCheck} title="LGU certificate" tone="success" right={<Badge label={status} tone={d.certificateValid && d.status === 'approved' ? 'success' : 'warning'} />} index={2}>
      {d.certificate ? (
        <>
          <SummaryRow label="Number" value={d.certificate.number} />
          <SummaryRow label="Expires" value={d.certificate.expiresOn} />
        </>
      ) : (
        <Text className="text-sm text-muted">No certificate yet.</Text>
      )}
      <Text weight="bold" className="pt-2 text-xs uppercase tracking-wider text-muted">
        {d.certificate ? 'Renewed certificate' : 'Add your certificate'}
      </Text>
      <Input placeholder="Certificate number" value={number} maxLength={40} onChangeText={setNumber} accessibilityLabel="Certificate number" />
      <Input placeholder="Expiry date (YYYY-MM-DD)" value={expiresOn} onChangeText={setExpiresOn} accessibilityLabel="Expiry date" />
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button
        title="Send to the admin"
        variant="outline"
        loading={busy}
        disabled={number.trim().length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)}
        onPress={() => {
          setBusy(true);
          setError(null);
          submit({ number, expiresOn })
            .then(() => {
              setNumber('');
              setExpiresOn('');
              notify.success('Certificate sent', 'The admin checks it with the LGU tourism office.');
            })
            .catch((e: unknown) => setError(errorMessage(e)))
            .finally(() => setBusy(false));
        }}
      />
    </SectionCard>
  );
}

function ReviewRow({ r }: { r: GuideDashboard['reviews'][number] }) {
  const reply = useMutation(api.guides.replyReview);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View className="gap-2 rounded-field bg-cream p-4">
      <View className="flex-row items-center gap-1.5">
        {Array.from({ length: r.rating }).map((_, i) => (
          <Icon key={i} as={Star} size="xs" className="text-star" />
        ))}
        <Text weight="bold" className="ml-1 text-sm">
          {r.touristFirstName}
        </Text>
        <Text className="text-xs text-muted">{shortDateTime(r.at)}</Text>
      </View>
      {r.comment ? <Text className="text-sm">{`“${r.comment}”`}</Text> : null}
      {r.reply ? (
        <View className="rounded-input bg-white p-3">
          <Text weight="bold" className="text-[11px] uppercase tracking-wider text-muted">
            Your reply
          </Text>
          <Text className="text-sm">{r.reply}</Text>
        </View>
      ) : open ? (
        <View className="gap-2">
          <Input placeholder="Your reply" value={text} maxLength={500} onChangeText={setText} accessibilityLabel="Your reply" />
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <Button
            title="Send reply"
            disabled={!text.trim()}
            onPress={() => {
              setError(null);
              reply({ reviewId: r._id as Id<'guideReviews'>, reply: text }).catch((e: unknown) => setError(errorMessage(e)));
            }}
          />
        </View>
      ) : (
        <Button title="Reply to review" variant="ghost" className="min-h-10 self-start px-0" textClassName="text-sm" onPress={() => setOpen(true)} />
      )}
    </View>
  );
}

