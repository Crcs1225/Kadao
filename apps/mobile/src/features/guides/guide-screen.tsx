import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { quoteGuide, type GuideRequest } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Star } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Card, Chip, EmptyState, Header, Input, Label, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A guide's profile, rates and reviews, with the request form. */
export function GuideScreen({ guideId }: { guideId: Id<'guides'> }) {
  const [today] = useState(() => manilaToday());
  const g = useQuery(api.guides.get, { guideId, onDate: today });
  if (g === undefined) return <Screen header={<Header title="Guide" />}><ActivityIndicator className="mt-10" color={colors.primary} /></Screen>;
  if (g === null) return <Screen header={<Header title="Guide" />}><EmptyState title="This guide is not available" body="They may be paused or their certificate is being renewed." /></Screen>;
  return (
    <Screen header={<Header title={g.name} />}>
      <View className="gap-4 px-6">
        <Card className="gap-2">
          <Text className="text-xs text-success">LGU-certified · until {g.certificate?.expiresOn}</Text>
          {g.ratingCount > 0 ? (
            <View className="flex-row items-center gap-1">
              <Star size={14} color={colors.star} fill={colors.star} />
              <Text className="text-xs text-muted">{g.rating.toFixed(1)} ({g.ratingCount})</Text>
            </View>
          ) : null}
          <Text className="text-sm">{g.bio}</Text>
          {g.specialties.length ? <Text className="text-xs text-primary">{g.specialties.join(' · ')}</Text> : null}
        </Card>
        <Card className="gap-1">
          <Label>Rates · cash at the tour</Label>
          <Text className="text-sm">Guiding: {pesoExact(g.rates.hourly)} per hour</Text>
          {g.rates.photoAddOn !== null ? <Text className="text-sm">Photographer add-on: {pesoExact(g.rates.photoAddOn)} per tour</Text> : null}
          {g.rates.fullDayPackage !== null ? <Text className="text-sm">Full day, photos included: {pesoExact(g.rates.fullDayPackage)}</Text> : null}
        </Card>
        <RequestForm guideId={g._id} name={g.name} rates={g.rates} freeDates={g.freeDates} />
        <Label>Reviews</Label>
        {g.reviews.length === 0 ? <Text className="text-sm text-muted">No reviews yet.</Text> : null}
        {g.reviews.map((r) => (
          <Card key={r._id} className="gap-1">
            <Text weight="bold">{'★'.repeat(r.rating)}</Text>
            {r.comment ? <Text className="text-sm">{`"${r.comment}"`}</Text> : null}
            {r.reply ? <Text className="text-xs text-muted">{g.name.split(' ')[0]}: {r.reply}</Text> : null}
          </Card>
        ))}
      </View>
    </Screen>
  );
}

function RequestForm({ guideId, name, rates, freeDates }: { guideId: Id<'guides'>; name: string; rates: Parameters<typeof quoteGuide>[0]; freeDates: string[] }) {
  const request = useMutation(api.guides.request);
  const [date, setDate] = useState(freeDates[0] ?? '');
  const [startTime, setStartTime] = useState('08:00');
  const [kind, setKind] = useState<'hourly' | 'fullDay'>('hourly');
  const [hours, setHours] = useState(3);
  const [photoAddOn, setPhotoAddOn] = useState(false);
  const [groupSize, setGroupSize] = useState('2');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const req: GuideRequest = kind === 'fullDay' ? { kind: 'fullDay' } : { kind: 'hourly', hours, photoAddOn: photoAddOn && rates.photoAddOn !== null };
  // Preview only: the server prices the request again from the guide's rates.
  const preview = (() => { try { return quoteGuide(rates, req); } catch { return null; } })();
  const size = Number(groupSize);

  if (freeDates.length === 0) return <Card><Text className="text-sm text-muted">{`${name.split(' ')[0]} has no open days in the next weeks. Check back later or choose another guide.`}</Text></Card>;
  const ready = !!date && TIME.test(startTime) && Number.isInteger(size) && size >= 1 && size <= 20 && !!preview;

  return (
    <Card className="gap-3">
      <Label>{`Request ${name.split(' ')[0]}`}</Label>
      <View className="flex-row flex-wrap gap-2">{freeDates.slice(0, 14).map((d) => <Chip key={d} label={d.slice(5)} selected={date === d} onPress={() => setDate(d)} />)}</View>
      <Input placeholder="Start time (24h), e.g. 08:00" value={startTime} onChangeText={setStartTime} keyboardType="numbers-and-punctuation" accessibilityLabel="Start time" />
      <Input placeholder="Group size (1 to 20)" value={groupSize} onChangeText={setGroupSize} keyboardType="number-pad" accessibilityLabel="Group size" />
      <View className="flex-row flex-wrap gap-2">
        <Chip label="By the hour" selected={kind === 'hourly'} onPress={() => setKind('hourly')} />
        {rates.fullDayPackage !== null ? <Chip label="Full-day package" selected={kind === 'fullDay'} onPress={() => setKind('fullDay')} /> : null}
      </View>
      {kind === 'hourly' ? (
        <View className="gap-2">
          <View className="flex-row flex-wrap gap-2">{[2, 3, 4, 5, 6, 8].map((h) => <Chip key={h} label={`${h} h`} selected={hours === h} onPress={() => setHours(h)} />)}</View>
          {rates.photoAddOn !== null ? <Chip label={`Photographer add-on (${pesoExact(rates.photoAddOn)})`} selected={photoAddOn} onPress={() => setPhotoAddOn(!photoAddOn)} /> : null}
        </View>
      ) : null}
      <Input placeholder="Note for the guide (optional)" value={note} onChangeText={setNote} maxLength={300} multiline accessibilityLabel="Note for the guide" />
      {preview ? (
        <View className="gap-1 rounded-xl bg-cream p-3">
          {preview.lines.map((l) => (
            <View key={l.label} className="flex-row justify-between"><Text className="text-sm text-muted">{l.label}</Text><Text weight="semibold" className="text-sm">{pesoExact(l.amount)}</Text></View>
          ))}
          <View className="flex-row justify-between border-t border-line pt-1"><Text weight="bold" className="text-sm">Total · cash to the guide</Text><Text weight="bold" className="text-sm text-primary">{pesoExact(preview.total)}</Text></View>
        </View>
      ) : null}
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button title="Send request" loading={busy} disabled={!ready} onPress={() => {
        setBusy(true);
        setError(null);
        request({ guideId, date, startTime, groupSize: size, request: req, note })
          .then(() => router.replace('/tourist/guides/mine'), (e: unknown) => setError(errorMessage(e)))
          .finally(() => setBusy(false));
      }} />
      <Text className="text-xs text-muted">Nothing is paid now. The guide accepts or declines; you pay them in cash on the day.</Text>
    </Card>
  );
}
