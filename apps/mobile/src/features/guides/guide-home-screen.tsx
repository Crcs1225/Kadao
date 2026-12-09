import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useAuthActions } from '@convex-dev/auth/react';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { AlertTriangle, KeyRound, LogOut } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Badge, Button, Card, Chip, Header, Input, Label, Screen, Text } from '@/components/ui';
import { errorMessage, peso } from '@/lib/format';
import { forgetThisPhone } from '@/lib/push';
import { manilaToday } from '@/lib/time';

type Request = { kind: 'hourly'; hours: number; photoAddOn: boolean } | { kind: 'fullDay' };
const requestLabel = (r: Request) => (r.kind === 'fullDay' ? 'Full day' : `${r.hours} hour${r.hours === 1 ? '' : 's'}${r.photoAddOn ? ' + photos' : ''}`);
const dayLabel = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', weekday: 'short', day: 'numeric' });
const longDay = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const fmtDay = (date: string, f = longDay) => f.format(new Date(`${date}T00:00:00Z`));

/**
 * The guide's home in the app (P2-01, P2-02): requests to answer, upcoming tours, open days and
 * earnings, with SOS. Profile, rates and the certificate stay on the Kadao website.
 */
export function GuideHomeScreen() {
  const [today] = useState(() => manilaToday());
  const d = useQuery(api.guides.dashboard, { onDate: today });
  const respond = useMutation(api.guides.respond);
  const complete = useMutation(api.guides.complete);
  const setDay = useMutation(api.guides.setDay);
  const { signOut } = useAuthActions();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plans, setPlans] = useState<Record<string, string>>({});

  async function run(key: string, fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen header={<Header title="Guide" />}>
      <View className="gap-4 px-6 pb-10">
        {d === undefined ? <ActivityIndicator className="mt-10" color={colors.primary} /> : d === null ? (
          <Card className="gap-1">
            <Text weight="bold">Finish your guide sign-up on the website</Text>
            <Text className="text-sm text-muted">Add your tour guide certificate and profile on the Kadao website with this account. Kadao checks it before tourists can book you.</Text>
          </Card>
        ) : (
          <>
            <Card className="gap-2">
              <Text weight="extrabold" className="text-xl">{d.name}</Text>
              <View className="flex-row flex-wrap gap-2">
                <Badge label={d.listed ? 'Shown to tourists' : 'Hidden from tourists'} tone={d.listed ? 'success' : 'neutral'} />
                {d.status !== 'approved' ? <Badge label={d.status === 'pending' ? 'Waiting for Kadao' : d.status} tone="warning" /> : null}
              </View>
              {!d.certificateValid ? (
                <Text className="text-sm text-danger">Your certificate is missing or expired, so tourists cannot book you. Add the renewed certificate on the Kadao website.</Text>
              ) : null}
              <View className="mt-1 flex-row gap-3">
                <View className="flex-1 rounded-2xl bg-cream p-3">
                  <Text className="text-xs text-muted">This month</Text>
                  <Text weight="bold" className="text-lg">{peso(d.monthEarnings)}</Text>
                </View>
                <View className="flex-1 rounded-2xl bg-cream p-3">
                  <Text className="text-xs text-muted">Rating</Text>
                  <Text weight="bold" className="text-lg">{d.ratingCount ? `${d.rating.toFixed(1)} ★ (${d.ratingCount})` : 'No ratings yet'}</Text>
                </View>
              </View>
            </Card>

            {error ? <Text className="text-sm text-danger">{error}</Text> : null}

            <Card className="gap-3">
              <Label>Requests</Label>
              {d.requests.length === 0 ? <Text className="text-sm text-muted">No requests right now.</Text> : d.requests.map((r) => (
                <View key={r._id} className="gap-2 rounded-2xl bg-cream p-3">
                  <Text weight="bold">{fmtDay(r.date)} · {r.startTime}</Text>
                  <Text className="text-sm text-muted">{r.touristFirstName} · {r.groupSize} {r.groupSize === 1 ? 'person' : 'people'} · {requestLabel(r.request)} · {peso(r.quote.total)} cash</Text>
                  {r.note ? <Text className="text-sm">“{r.note}”</Text> : null}
                  <Input placeholder="Your plan for the day (optional)" value={plans[r._id] ?? ''} onChangeText={(text) => setPlans((p) => ({ ...p, [r._id]: text }))} maxLength={500} multiline />
                  <View className="flex-row gap-2">
                    <Button title="Accept" className="flex-1" loading={busy === `accept-${r._id}`}
                      onPress={() => void run(`accept-${r._id}`, () => respond({ guideBookingId: r._id as Id<'guideBookings'>, accept: true, itinerary: plans[r._id] ?? '' }))} />
                    <Button title="Decline" variant="outline" className="flex-1" loading={busy === `decline-${r._id}`}
                      onPress={() => void run(`decline-${r._id}`, () => respond({ guideBookingId: r._id as Id<'guideBookings'>, accept: false }))} />
                  </View>
                </View>
              ))}
            </Card>

            <Card className="gap-3">
              <Label>Upcoming tours</Label>
              {d.upcoming.length === 0 ? <Text className="text-sm text-muted">No tours booked yet.</Text> : d.upcoming.map((r) => (
                <View key={r._id} className="gap-2 rounded-2xl bg-cream p-3">
                  <Text weight="bold">{fmtDay(r.date)} · {r.startTime}{r.date < today ? ' · to close' : ''}</Text>
                  <Text className="text-sm text-muted">{r.touristFirstName} · {r.groupSize} {r.groupSize === 1 ? 'person' : 'people'} · {requestLabel(r.request)} · collect {peso(r.quote.total)} in cash</Text>
                  {r.itinerary ? <Text className="text-sm">Plan: {r.itinerary}</Text> : null}
                  <Button title="Tour done, cash received" variant="outline" loading={busy === `done-${r._id}`}
                    onPress={() => void run(`done-${r._id}`, () => complete({ guideBookingId: r._id as Id<'guideBookings'> }))} />
                </View>
              ))}
            </Card>

            <Card className="gap-3">
              <Label>Days you can guide</Label>
              <Text className="text-xs text-muted">Tap a day to open or close it. Tourists can only request open days; booked days stay booked.</Text>
              <View className="flex-row flex-wrap gap-2">
                {d.calendar.slice(0, 21).map((c) => (
                  <Chip key={c.date} label={`${fmtDay(c.date, dayLabel)}${c.state === 'booked' ? ' · booked' : ''}`} selected={c.state !== 'off'} disabled={c.state === 'booked' || busy !== null}
                    onPress={() => void run(`day-${c.date}`, () => setDay({ date: c.date, available: c.state === 'off' }))} />
                ))}
              </View>
            </Card>

            <Text className="px-1 text-xs text-muted">Your profile, rates and certificate are on the Kadao website.</Text>
          </>
        )}

        <Pressable onPress={() => router.push('/guide/sos')} className="min-h-14 flex-row items-center gap-4 rounded-card bg-danger px-5 active:opacity-80">
          <AlertTriangle size={20} color={colors.white} />
          <Text weight="bold" className="text-white">SOS: share my location or call for help</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/change-password')} className="min-h-14 flex-row items-center gap-4 rounded-card border border-line bg-white px-5 active:opacity-80">
          <KeyRound size={20} color={colors.muted} />
          <Text weight="semibold">Change password</Text>
        </Pressable>
        <Pressable onPress={() => void forgetThisPhone().then(() => signOut()).then(() => router.replace('/sign-in'))} className="min-h-14 flex-row items-center gap-4 rounded-card bg-danger-soft px-5 active:opacity-80">
          <LogOut size={20} color={colors.danger} />
          <Text weight="bold" className="text-danger">Sign out</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
