import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { quoteGuide, type GuideRequest } from '@kadao/core';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { BadgeCheck, CalendarDays, MessageSquareQuote, Star, UserRound, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { DateCalendarField } from '@/components/date-calendar';
import { FavoriteButton } from '@/components/favorite-button';
import { TimeField } from '@/components/time-field';
import {
  Badge,
  Button,
  Chip,
  DetailScreen,
  EmptyState,
  GlassPill,
  Header,
  Icon,
  InfoNote,
  Input,
  LoadingState,
  Screen,
  SectionCard,
  Stepper,
  SummaryRow,
  Text,
} from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';
import { ShareButton } from '@/features/listings/share-button';

/** A guide's profile, rates and reviews, with the request form. */
export function GuideScreen({ guideId }: { guideId: Id<'guides'> }) {
  const [today] = useState(() => manilaToday());
  const g = useQuery(api.guides.get, { guideId, onDate: today });
  if (g === undefined)
    return (
      <Screen header={<Header title="Guide" />}>
        <LoadingState label="Loading the guide…" />
      </Screen>
    );
  if (g === null)
    return (
      <Screen header={<Header title="Guide" />}>
        <EmptyState Icon={UserRound} title="This guide is not available" body="They may be paused or their certificate is being renewed." />
      </Screen>
    );
  const first = g.name.split(' ')[0];
  return (
    <DetailScreen
      hero={{
        Icon: UserRound,
        gradient: 'ride',
        eyebrow: 'Local guide',
        title: g.name,
        right: <View className="flex-row gap-2"><ShareButton kind="guide" listingId={g._id} name={g.name} /><FavoriteButton kind="guide" targetId={g._id} label={g.name} /></View>,
        subtitle: g.bio,
        chips: (
          <>
            <Badge
              label={`Certified · until ${g.certificate?.expiresOn ?? ''}`}
              tone="success"
              icon={<Icon as={BadgeCheck} size="2xs" className="text-success" />}
            />
            {g.trusted ? <Badge label="Kadao Trusted" tone="warning" /> : null}
            {g.ratingCount > 0 ? (
              <GlassPill>
                <Icon as={Star} size="xs" className="text-star" />
                <Text weight="bold" className="text-xs">{`${g.rating.toFixed(1)} (${g.ratingCount})`}</Text>
              </GlassPill>
            ) : null}
          </>
        ),
      }}>
      <View className="gap-5 px-6 pt-3">
        {g.specialties.length ? (
          <View className="flex-row flex-wrap gap-2">
            {g.specialties.map((sp) => (
              <Badge key={sp} label={sp} />
            ))}
          </View>
        ) : null}
        <SectionCard Icon={Wallet} title="Rates" hint="Cash at the tour" tone="success" index={1}>
          <SummaryRow label="Guiding" value={`${pesoExact(g.rates.hourly)} / hour`} />
          {g.rates.photoAddOn !== null ? <SummaryRow label="Photographer add-on" value={`${pesoExact(g.rates.photoAddOn)} / tour`} /> : null}
          {g.rates.fullDayPackage !== null ? <SummaryRow label="Full day, photos included" value={pesoExact(g.rates.fullDayPackage)} /> : null}
        </SectionCard>
        {g.bookingOpen ? (
          <RequestForm guideId={g._id} name={g.name} rates={g.rates} freeDates={g.freeDates} />
        ) : (
          <InfoNote>Guide bookings are not open yet.</InfoNote>
        )}
        <SectionCard Icon={MessageSquareQuote} title="Reviews" hint={g.reviews.length ? `${g.reviews.length}` : undefined} tone="accent">
          {g.reviews.length === 0 ? <Text className="text-sm text-muted">No reviews yet.</Text> : null}
          {g.reviews.map((r) => (
            <View key={r._id} className="gap-1 rounded-input bg-cream p-3">
              <View className="flex-row gap-0.5">
                {Array.from({ length: r.rating }).map((_, i) => (
                  <Icon key={i} as={Star} size="xs" className="text-star" />
                ))}
              </View>
              {r.comment ? <Text className="text-sm">{`"${r.comment}"`}</Text> : null}
              {r.reply ? <Text className="text-xs text-muted">{`${first}: ${r.reply}`}</Text> : null}
            </View>
          ))}
        </SectionCard>
      </View>
    </DetailScreen>
  );
}

function RequestForm({
  guideId,
  name,
  rates,
  freeDates,
}: {
  guideId: Id<'guides'>;
  name: string;
  rates: Parameters<typeof quoteGuide>[0];
  freeDates: string[];
}) {
  const request = useMutation(api.guides.request);
  const [selectedDate, setDate] = useState('');
  const date = freeDates.includes(selectedDate) ? selectedDate : freeDates[0] ?? '';
  const [startTime, setStartTime] = useState('08:00');
  const [kind, setKind] = useState<'hourly' | 'fullDay'>('hourly');
  const [hours, setHours] = useState(3);
  const [photoAddOn, setPhotoAddOn] = useState(false);
  const [size, setSize] = useState(2);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const req: GuideRequest = kind === 'fullDay' ? { kind: 'fullDay' } : { kind: 'hourly', hours, photoAddOn: photoAddOn && rates.photoAddOn !== null };
  // Preview only: the server prices the request again from the guide's rates.
  const preview = (() => {
    try {
      return quoteGuide(rates, req);
    } catch {
      return null;
    }
  })();

  if (freeDates.length === 0)
    return <InfoNote tone="warning">{`${name.split(' ')[0]} has no open days in the next weeks. Check back later or choose another guide.`}</InfoNote>;
  const ready = !!date && !!preview;

  return (
    <SectionCard Icon={CalendarDays} title={`Request ${name.split(' ')[0]}`} index={2}>
      <DateCalendarField
        date={date}
        firstDate={freeDates[0]!}
        lastDate={freeDates[freeDates.length - 1]!}
        isDateDisabled={(day) => !freeDates.includes(day)}
        onSelect={setDate}
      />
      <TimeField label="Start time" value={startTime} onSelect={setStartTime} />
      <View className="flex-row items-center justify-between">
        <Text weight="semibold">People</Text>
        <Stepper label="people" value={size} min={1} max={20} onChange={setSize} />
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Chip label="By the hour" selected={kind === 'hourly'} onPress={() => setKind('hourly')} />
        {rates.fullDayPackage !== null ? <Chip label="Full-day package" selected={kind === 'fullDay'} onPress={() => setKind('fullDay')} /> : null}
      </View>
      {kind === 'hourly' ? (
        <View className="gap-2">
          <View className="flex-row flex-wrap gap-2">
            {[2, 3, 4, 5, 6, 8].map((h) => (
              <Chip key={h} label={`${h} h`} selected={hours === h} onPress={() => setHours(h)} />
            ))}
          </View>
          {rates.photoAddOn !== null ? (
            <Chip label={`Photographer add-on (${pesoExact(rates.photoAddOn)})`} selected={photoAddOn} onPress={() => setPhotoAddOn(!photoAddOn)} />
          ) : null}
        </View>
      ) : null}
      <Input
        placeholder="Note for the guide (optional)"
        value={note}
        onChangeText={setNote}
        maxLength={300}
        multiline
        accessibilityLabel="Note for the guide"
      />
      {preview ? (
        <View className="gap-1 rounded-input bg-cream p-3">
          {preview.lines.map((l) => (
            <View key={l.label} className="flex-row justify-between">
              <Text className="text-sm text-muted">{l.label}</Text>
              <Text weight="semibold" className="text-sm">
                {pesoExact(l.amount)}
              </Text>
            </View>
          ))}
          <View className="flex-row justify-between border-t border-line pt-1">
            <Text weight="bold" className="text-sm">
              Total · cash to the guide
            </Text>
            <Text weight="bold" className="text-sm text-primary">
              {pesoExact(preview.total)}
            </Text>
          </View>
        </View>
      ) : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button
        title="Send request"
        loading={busy}
        disabled={!ready}
        onPress={() => {
          setBusy(true);
          setError(null);
          request({ guideId, date, startTime, groupSize: size, request: req, note })
            .then(
              () => router.replace('/tourist/guides/mine'),
              (e: unknown) => setError(errorMessage(e)),
            )
            .finally(() => setBusy(false));
        }}
      />
      <InfoNote>Nothing is paid now. The guide accepts or declines; you pay them in cash on the day.</InfoNote>
    </SectionCard>
  );
}
