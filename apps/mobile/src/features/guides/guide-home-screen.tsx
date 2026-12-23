import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { UserRoundPen } from 'lucide-react-native';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { MenuGroup, Badge, Button, CalendarLegend, Card, EmptyState, ErrorText, Input, Label, Loading, MenuRow, MonthCalendar, Screen, TabHeader, Text, TextButton } from '@/components/ui';
import { AccountPage } from '@/features/account/account-page';
import { VerificationChecklist } from '@/features/account/verification-checklist';
import { PartnerTrafficCard, TrustedStatusCard } from '@/features/trust/partner-cards';
import { useSession } from '@/lib/auth';
import { errorMessage, peso } from '@/lib/format';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';
import { clockLabel, manilaToday, whenLabel } from '@/lib/time';
import { openWebPage } from '@/lib/web';
import { useSubmit } from '@kadao/ui/use-submit';
import { CheckInScanButton } from '@/features/check-in/check-in-scan-button';
import { needsCheckInScan } from '@kadao/core';

type Request = { kind: 'hourly'; hours: number; photoAddOn: boolean } | { kind: 'fullDay' };
const requestLabel = (r: Request) => (r.kind === 'fullDay' ? 'Full day' : `${r.hours} hour${r.hours === 1 ? '' : 's'}${r.photoAddOn ? ' + photos' : ''}`);
const longDay = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const fmtDay = (date: string, f = longDay) => f.format(new Date(`${date}T00:00:00Z`));

/**
 * The guide's home in the app (P2-01, P2-02): requests to answer, upcoming tours and earnings. Open days
 * are in Calendar. Profile, rates and the certificate stay on the Kadao website.
 */
export function GuideHomeScreen() {
  const [today] = useState(() => manilaToday());
  const d = useQuery(api.guides.dashboard, { onDate: today });
  const respond = useMutation(api.guides.respond);
  const complete = useMutation(api.guides.complete);
  const cancel = useMutation(api.guides.cancelByGuide);
  const money = useMoneyConfirmation();
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useSubmit(errorMessage);
  const [plans, setPlans] = useState<Record<string, string>>({});


  return (
    <Screen header={<TabHeader title="My tours" />}>
      <Box className="gap-4 px-6 pb-10">
        {d === undefined ? <Loading /> : d === null ? (
          <Card className="gap-1">
            <Text weight="bold">Finish your guide sign-up</Text>
            <Text className="mb-2 text-sm text-muted">Tell visitors about yourself and set your rate. Kadao checks it before tourists can book you.</Text>
            <Button title="Fill in the guide form" onPress={() => router.push('/partner/guide')} />
          </Card>
        ) : (
          <>
            <Card className="gap-2">
              <Text weight="extrabold" className="text-xl">{d.name}</Text>
              <Box className="flex-row flex-wrap gap-2">
                <Badge label={d.listed ? 'Shown to tourists' : 'Hidden from tourists'} tone={d.listed ? 'success' : 'neutral'} />
                {d.status !== 'approved' ? <Badge label={d.status === 'pending' ? 'Waiting for Kadao' : d.status} tone="warning" /> : null}
              </Box>
              {d.certificate && !d.certificateValid ? (
                <Text className="text-sm text-muted">Your LGU certificate expired. Tourists can still book you. Add the renewed one on the Kadao website.</Text>
              ) : null}
              <Box className="mt-1 flex-row gap-3">
                <Box className="flex-1 rounded-2xl bg-cream p-3">
                  <Text className="text-xs text-muted">This month</Text>
                  <Text weight="bold" className="text-lg">{peso(d.monthEarnings)}</Text>
                </Box>
                <Box className="flex-1 rounded-2xl bg-cream p-3">
                  <Text className="text-xs text-muted">Rating</Text>
                  <Text weight="bold" className="text-lg">{d.ratingCount ? `${d.rating.toFixed(1)} ★ (${d.ratingCount})` : 'No ratings yet'}</Text>
                </Box>
              </Box>
            </Card>

            <ErrorText>{error}</ErrorText>

            <CheckInScanButton label="Scan to start a tour" />

            <Card className="gap-3">
              <Label>Requests</Label>
              {d.requests.length === 0 ? <Text className="text-sm text-muted">No requests right now.</Text> : d.requests.map((r) => (
                <Box key={r._id} className="gap-2 rounded-2xl bg-cream p-3">
                  <Text weight="bold">{fmtDay(r.date)} · {clockLabel(r.startTime)}</Text>
                  <Text className="text-sm text-muted">{r.touristFirstName} · {r.groupSize} {r.groupSize === 1 ? 'person' : 'people'} · {requestLabel(r.request)} · {peso(r.quote.total)} cash</Text>
                  {r.answerBy ? <Text className="text-xs text-danger">Answer by {whenLabel(r.answerBy)}, or the request closes.</Text> : null}
                  {r.note ? <Text className="text-sm">“{r.note}”</Text> : null}
                  <Input placeholder="Your plan for the day (optional)" value={plans[r._id] ?? ''} onChangeText={(text) => setPlans((p) => ({ ...p, [r._id]: text }))} maxLength={500} multiline />
                  <Box className="flex-row gap-2">
                    <Button title="Accept" className="flex-1" loading={busy === `accept-${r._id}`}
                      onPress={() => void run(`accept-${r._id}`, () => respond({ guideBookingId: r._id as Id<'guideBookings'>, accept: true, itinerary: plans[r._id] ?? '' }))} />
                    <Button title="Decline" variant="outline" className="flex-1" loading={busy === `decline-${r._id}`}
                      onPress={() => void run(`decline-${r._id}`, () => respond({ guideBookingId: r._id as Id<'guideBookings'>, accept: false }))} />
                  </Box>
                </Box>
              ))}
            </Card>

            <Card className="gap-3">
              <Label>Upcoming tours</Label>
              {d.upcoming.length === 0 ? <Text className="text-sm text-muted">No tours booked yet.</Text> : d.upcoming.map((r) => (
                <Box key={r._id} className="gap-2 rounded-2xl bg-cream p-3">
                  <Text weight="bold">{fmtDay(r.date)} · {clockLabel(r.startTime)}{r.date < today ? ' · to close' : ''}</Text>
                  <Text className="text-sm text-muted">{r.touristFirstName} · {r.groupSize} {r.groupSize === 1 ? 'person' : 'people'} · {requestLabel(r.request)} · collect {peso(r.quote.total)} in cash</Text>
                  {r.itinerary ? <Text className="text-sm">Plan: {r.itinerary}</Text> : null}
                  {r.feeWaiting ? <Text className="text-xs text-danger">{"Waiting for the tourist to pay Kadao's fee. If they do not, the tour is cancelled and your day freed."}</Text> : null}
                  {r.canCancel ? (cancelling === r._id ? (
                    <Box className="gap-2">
                      <Input placeholder="Why you cancel (the tourist reads this)" accessibilityLabel="Why you cancel" value={reason} onChangeText={setReason} maxLength={300} multiline />
                      <Button title="Cancel this tour" variant="danger" disabled={reason.trim().length < 3} loading={busy === `cancel-${r._id}`}
                        onPress={() => money.confirm({
                          title: 'Cancel this guided tour?',
                          message: 'If a booking fee was paid, Kadao returns it to the guest through the original payment method or Kadao credit, as applicable.',
                          confirmLabel: 'Cancel tour',
                        }, () => { void run(`cancel-${r._id}`, () => cancel({ guideBookingId: r._id as Id<'guideBookings'>, reason })); })} />
                      <Text className="text-xs text-muted">The tourist is told at once and the day closes in your calendar.</Text>
                      <TextButton title="Keep the tour" tone="muted" onPress={() => setCancelling(null)} />
                    </Box>
                  ) : <TextButton title="I can't make this tour" tone="muted" onPress={() => { setReason(''); setCancelling(r._id); }} />) : null}
                  {needsCheckInScan(r.date) && !(r.checkedInAt !== null && r.date < today) ? (
                    <Text weight="semibold" className={r.checkedInAt !== null ? 'text-sm text-success' : 'text-sm text-primary'}>
                      {r.checkedInAt !== null ? (r.request.kind === 'fullDay' ? 'Started · mark it done tomorrow' : 'Started · scan the QR again at the end') : r.date < today ? 'Never scanned in · Kadao will ask you about it' : 'Scan the QR to start the tour'}
                    </Text>
                  ) : <Button title="Tour done, cash received" variant="outline" loading={busy === `done-${r._id}`}
                    onPress={() => money.confirm({
                      title: 'Confirm cash received',
                      message: `Confirm you received ${peso(r.quote.total)} in cash from the guest before completing this tour.`,
                      confirmLabel: 'Complete tour',
                    }, () => { void run(`done-${r._id}`, () => complete({ guideBookingId: r._id as Id<'guideBookings'> })); })} />}
                </Box>
              ))}
            </Card>

          </>
        )}
      </Box>
      {money.dialog}
    </Screen>
  );
}

/** The days the guide is open for requests. */
export function GuideCalendarScreen() {
  const [today] = useState(() => manilaToday());
  const d = useQuery(api.guides.dashboard, { onDate: today });
  const setDay = useMutation(api.guides.setDay);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (date: string, available: boolean) => {
    setBusy(true);
    setError(null);
    setDay({ date, available }).catch((e: unknown) => setError(errorMessage(e))).finally(() => setBusy(false));
  };

  return (
    <Screen header={<TabHeader title="Calendar" />}>
      <Box className="gap-4 px-6">
        <Text className="text-sm text-muted">Tap a day to open or close it. Tourists can only request open days; booked days stay booked.</Text>
        <ErrorText>{error}</ErrorText>
        {d === undefined ? <Loading /> : d === null ? <EmptyState inset={false} Icon={UserRoundPen} title="Finish your guide sign-up first" body="Add your profile on the Kadao website." /> : (
          <Card className="gap-4">
            <MonthCalendar
              min={d.calendar[0]!.date}
              max={d.calendar.at(-1)!.date}
              mark={(day) => {
                const state = d.calendar.find((c) => c.date === day)?.state;
                return state === 'booked' ? { look: 'booked', off: true, note: 'booked' } : state === 'available' ? { look: 'open', note: 'open' } : { note: 'closed' };
              }}
              onPress={(day) => { if (!busy) change(day, d.calendar.find((c) => c.date === day)?.state === 'off'); }}
            />
            <CalendarLegend items={[{ look: 'open', label: 'Open' }, { look: 'booked', label: 'Booked' }, { look: 'off', label: 'Closed' }]} />
          </Card>
        )}
      </Box>
    </Screen>
  );
}

export function GuideAccountScreen() {
  const profile = useProfile();
  const { signOut } = useSession();
  const d = useQuery(api.guides.dashboard, { onDate: manilaToday() });
  return (
    <AccountPage name={profile?.name ?? ''} detail="Local guide" onSignOut={() => forgetThisPhone().then(signOut)}
      stats={d ? [{ label: 'Your rating', value: d.ratingCount ? `${d.rating.toFixed(1)} ★ (${d.ratingCount})` : 'None yet' }, { label: 'This month', value: peso(d.monthEarnings) }] : undefined}>
      <MenuGroup title="Guide profile">
        <MenuRow Icon={UserRoundPen} tone="accent" label="Profile and rates" hint="Opens the Kadao website" onPress={() => void openWebPage('/guide')} />
      </MenuGroup>
      <VerificationChecklist />
      <TrustedStatusCard />
      <PartnerTrafficCard />
    </AccountPage>
  );
}
