import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { CalendarCheck, CheckCircle2, Inbox, Users, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { colors } from '@kadao/ui';

import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  enterStep,
  Icon,
  InfoNote,
  LargeTitleScreen,
  LoadingState,
  MotionView,
  SectionCard,
  StatHero,
  Switch,
  Text,
  useNotify,
} from '@/components/ui';
import { errorMessage, greeting, pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';

import { dayLabel, requestLabel, type GuideBooking, type GuideDashboard } from './shared';

/** Guide app, Today: earnings, visibility, new requests to answer and the tours coming up. */
export function GuideTodayScreen() {
  const today = manilaToday();
  const d = useQuery(api.guides.dashboard, { onDate: today });
  const setVisible = useMutation(api.guides.setVisible).withOptimisticUpdate((store, { visible }) => {
    const args = { onDate: today };
    const current = store.getQuery(api.guides.dashboard, args);
    if (current) store.setQuery(api.guides.dashboard, args, { ...current, visible });
  });
  const [error, setError] = useState<string | null>(null);

  if (d === undefined) return <LargeTitleScreen title="Today"><LoadingState label="Loading your day…" /></LargeTitleScreen>;
  if (d === null)
    return (
      <LargeTitleScreen title="Today">
        <View className="px-6">
          <InfoNote tone="warning">No guide profile is linked to this account yet. Contact the Kadao administrator to finish setup.</InfoNote>
        </View>
      </LargeTitleScreen>
    );

  const note =
    d.status === 'pending'
      ? 'The admin is checking your LGU certificate. Tourists will see you once it is verified.'
      : d.status === 'suspended'
        ? 'Your profile is paused by the admin. Contact the Kadao admin or the LGU tourism office.'
        : d.status === 'rejected'
          ? 'Your application was not approved. Contact the LGU tourism office.'
          : !d.certificateValid
            ? 'Your certificate has expired. Add a renewed one in Profile to be listed again.'
            : !d.visible
              ? 'You are paused: tourists cannot see or book you.'
              : 'Tourists can find you and request the days you open.';

  return (
    <LargeTitleScreen title={`${greeting()}, ${d.name.split(' ')[0]}`} subtitle={d.listed ? 'You are online for tourists' : 'You are hidden from tourists'}>
      <View className="gap-5 px-6 pt-2">
        <StatHero
          Icon={Wallet}
          label="This month · cash"
          value={pesoExact(d.monthEarnings)}
          stats={[
            { label: 'Tours served', value: String(d.toursServed) },
            { label: 'Rating', value: d.ratingCount ? d.rating.toFixed(1) : '–' },
          ]}
        />

        <MotionView entering={enterStep(1)}>
          <Card className="flex-row items-center gap-4 p-4">
            <View className="flex-1">
              <Text weight="bold">Show me to tourists</Text>
              <Text className="text-xs text-muted">{d.listed ? 'Publicly online' : 'Hidden from tourists'}</Text>
            </View>
            <Switch
              value={d.visible}
              disabled={d.status !== 'approved'}
              accessibilityLabel="Show me to tourists"
              onValueChange={(visible) => {
                setError(null);
                setVisible({ visible }).catch((e: unknown) => setError(errorMessage(e)));
              }}
            />
          </Card>
        </MotionView>
        <InfoNote tone={d.listed ? 'success' : 'warning'}>{note}</InfoNote>
        {error ? <InfoNote tone="error">{error}</InfoNote> : null}

        <SectionCard Icon={Inbox} title="New requests" right={d.requests.length ? <Badge label={`${d.requests.length} new`} /> : undefined} index={2}>
          {d.requests.length === 0 ? <Text className="text-sm text-muted">New requests from tourists appear here.</Text> : null}
          {d.requests.map((r) => (
            <RequestCard key={r._id} r={r} />
          ))}
        </SectionCard>

        <Upcoming upcoming={d.upcoming} today={today} />
      </View>
    </LargeTitleScreen>
  );
}

function RequestCard({ r }: { r: GuideBooking }) {
  const respond = useMutation(api.guides.respond);
  const notify = useNotify();
  const [itinerary, setItinerary] = useState('');
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setBusy(accept ? 'yes' : 'no');
    setError(null);
    respond({ guideBookingId: r._id as Id<'guideBookings'>, accept, itinerary })
      .then(() => (accept ? notify.success('Tour accepted', `${r.touristFirstName} gets a notification.`) : notify.info('Request declined')))
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(null));
  };
  return (
    <View className="gap-2 rounded-field bg-cream p-4">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-1.5">
          <Text weight="bold">{r.touristFirstName}</Text>
          <Icon as={Users} size="xs" className="text-muted" />
          <Text className="text-sm text-muted">{`${r.groupSize} pax`}</Text>
        </View>
        <Text weight="semibold" className="text-sm">{`${dayLabel(r.date)} · ${r.startTime}`}</Text>
      </View>
      <Text className="text-sm text-muted">
        {`${requestLabel(r)} · `}
        <Text weight="bold" className="text-sm">{pesoExact(r.quote.total)}</Text>
        {' cash'}
      </Text>
      {r.note ? <Text className="rounded-input bg-white p-3 text-sm">{`“${r.note}”`}</Text> : null}
      <TextInput
        value={itinerary}
        onChangeText={setItinerary}
        maxLength={500}
        multiline
        placeholder="Plan for the day (optional, sent when you accept)"
        placeholderTextColor={colors.faint}
        accessibilityLabel="Plan for the day"
        className="min-h-16 rounded-input bg-white p-3 font-sans text-sm text-ink"
        textAlignVertical="top"
      />
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <View className="flex-row gap-2">
        <Button title="Decline" variant="outline" className="flex-1" loading={busy === 'no'} disabled={busy !== null} onPress={() => answer(false)} />
        <Button title="Accept" className="flex-1" loading={busy === 'yes'} disabled={busy !== null} onPress={() => answer(true)} />
      </View>
    </View>
  );
}

function Upcoming({ upcoming, today }: { upcoming: GuideDashboard['upcoming']; today: string }) {
  const complete = useMutation(api.guides.complete);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<GuideBooking | null>(null);
  return (
    <SectionCard Icon={CalendarCheck} title="Your tours" tone="success" index={3}>
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      {upcoming.length === 0 ? <EmptyState Icon={CalendarCheck} title="No tours yet" body="Accepted tours appear here." /> : null}
      {upcoming.map((b) => (
        <View key={b._id} className="flex-row items-center gap-3 border-t border-line py-3">
          <View className="h-11 w-11 items-center justify-center rounded-input bg-primary-soft">
            <Text weight="extrabold" className="text-sm text-primary">
              {b.date.slice(8)}
            </Text>
          </View>
          <View className="min-w-0 flex-1">
            <Text weight="bold" numberOfLines={1}>{`${b.touristFirstName} · ${b.groupSize} pax`}</Text>
            <Text className="text-xs text-muted" numberOfLines={2}>{`${dayLabel(b.date)} · ${b.startTime} · ${requestLabel(b)} · ${pesoExact(b.quote.total)} cash`}</Text>
          </View>
          {b.date <= today ? (
            <Button title="Done" className="min-h-10 px-4" textClassName="text-sm" icon={<Icon as={CheckCircle2} size="sm" className="text-white" />} onPress={() => setConfirm(b)} />
          ) : (
            <Badge label="Upcoming" />
          )}
        </View>
      ))}
      <ConfirmDialog
        open={confirm !== null}
        icon={<Icon as={CheckCircle2} size="xl" className="text-success" />}
        title="Mark this tour done?"
        message={confirm ? `Confirm you received ${pesoExact(confirm.quote.total)} in cash from ${confirm.touristFirstName}.` : undefined}
        confirmLabel="Yes, done"
        onConfirm={() => {
          const b = confirm;
          setConfirm(null);
          if (!b) return;
          setError(null);
          complete({ guideBookingId: b._id as Id<'guideBookings'> }).catch((e: unknown) => setError(errorMessage(e)));
        }}
        onClose={() => setConfirm(null)}
      />
    </SectionCard>
  );
}
