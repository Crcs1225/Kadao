import { countOf, dayRange, dayText, needsCheckInScan } from '@kadao/core';
import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { ChatButton } from '@/features/chat/chat-button';
import { useConvex, useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { BedDouble, CalendarCheck, Car, CheckCircle2, Inbox, MessageCircle, Phone, Users, Wallet, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import {
  Badge,
  Button,
  ConfirmDialog,
  enterStep,
  Icon,
  InfoNote,
  Input,
  LargeTitleScreen,
  LoadingState,
  MotionView,
  SectionCard,
  StatHero,
  Text,
  useNotify,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage, pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';

import { PICKUP_STATUS, shortDay } from './shared';
import { CheckInScanButton } from '@/features/check-in/check-in-scan-button';

type Dash = NonNullable<ReturnType<typeof useQuery<typeof api.resorts.dashboard>>>;
type Req = Dash['requests'][number];

/** Stay owner app, Today: money, today's numbers, requests and inquiries to answer, the week, confirmed stays. */
export function ResortTodayScreen() {
  const today = manilaToday();
  const biz = useQuery(api.businessDashboard.resort, { today });
  // The dashboard needs a linked place (it errors without one), so it waits for the summary.
  const d = useQuery(api.resorts.dashboard, biz ? { onDate: today } : 'skip');
  if (biz === undefined || (biz && d === undefined)) return <LargeTitleScreen title="Today"><LoadingState label="Loading your bookings…" /></LargeTitleScreen>;
  if (!biz || !d)
    return (
      <LargeTitleScreen title="Today">
        <Box className="px-6">
          <InfoNote tone="warning">No stay is linked to this account yet. Contact the Kadao administrator.</InfoNote>
        </Box>
      </LargeTitleScreen>
    );
  const open = d.requests.filter((r) => r.status === 'requested' || (r.status === 'inquiry' && !r.reply));

  return (
    <LargeTitleScreen title="Today" subtitle={biz.resort.name}>
      <Box className="gap-5 px-6 pt-2">
        <CheckInScanButton label="Scan a guest's check-in QR" />
        <StatHero
          Icon={Wallet}
          label="Paid out to you"
          value={pesoExact(biz.takings.released)}
          stats={[
            { label: 'Arrivals today', value: String(biz.counts.arrivalsToday) },
            { label: 'Staying tonight', value: `${biz.counts.staysTonight}/${biz.counts.units}` },
          ]}
        />

        <MotionView entering={enterStep(1)}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
            {biz.week.map((w, i) => (
              <Box key={w.date} className={cn('w-[72px] items-center gap-1 rounded-field border px-2 py-3', i === 0 ? 'border-primary bg-primary-soft' : 'border-line bg-white')}>
                <Text weight="bold" className="text-xs text-muted">
                  {shortDay(w.date)}
                </Text>
                <Text weight="extrabold" className="text-xl">
                  {w.booked}
                </Text>
                <Text className="text-[11px] text-muted">{w.pending ? `${w.pending} waiting` : 'booked'}</Text>
              </Box>
            ))}
          </ScrollView>
        </MotionView>

        <SectionCard Icon={Inbox} title="Needs your answer" right={open.length ? <Badge label={`${open.length} new`} /> : undefined} index={2}>
          {open.length === 0 ? <Text className="text-sm text-muted">Nothing new. Requests and inquiries from guests appear here.</Text> : null}
          {open.map((r) => (
            <RequestCard key={r._id} r={r} today={today} />
          ))}
        </SectionCard>

        {biz.pickups.length ? (
          <SectionCard Icon={Car} title="Pick-ups under way" tone="accent" index={3}>
            {biz.pickups.map((p) => (
              <Box key={p.id} className="flex-row items-center justify-between gap-2 py-1">
                <Text className="flex-1 text-sm">{`${p.pickup} · ${dayText(p.date)}`}</Text>
                <Badge label={PICKUP_STATUS[p.status] ?? p.status} />
              </Box>
            ))}
          </SectionCard>
        ) : null}

        <ConfirmedStays today={today} />
      </Box>
    </LargeTitleScreen>
  );
}

function RequestCard({ r, today }: { r: Req; today: string }) {
  const respond = useMutation(api.resorts.respond);
  const replyInquiry = useMutation(api.resorts.replyInquiry);
  const notify = useNotify();
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const run = (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    setError(null);
    fn()
      .then(() => notify.success(ok))
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(null));
  };
  return (
    <Box className="gap-2 rounded-field bg-cream p-4">
      <Box className="flex-row items-center justify-between gap-2">
        <Text weight="bold" className="flex-1">
          {r.guestName ?? r.guestFirstName}
        </Text>
        <Badge label={r.status === 'inquiry' ? 'Inquiry' : (r.roomName ?? 'Room')} tone={r.status === 'inquiry' ? 'neutral' : 'primary'} />
      </Box>
      <Box className="flex-row flex-wrap gap-2">
        <Chip Glyph={CalendarCheck} text={`${dayRange(r.checkIn, r.checkOut)}${r.nights ? ` · ${r.nights} n` : ''}`} />
        {r.guests ? <Chip Glyph={Users} text={countOf(r.guests, 'guest')} /> : null}
        {r.stayPrice ? <Chip Glyph={Wallet} text={pesoExact(r.stayPrice.total)} /> : null}
      </Box>
      {r.message && !/^DEMO-(OWNER|STAY)-/.test(r.message) ? <Text className="rounded-input bg-white p-3 text-sm">{`“${r.message}”`}</Text> : null}
      {r.guestPhone ? (
        <Button title={`Call ${r.guestPhone}`} variant="ghost" className="min-h-9 self-start px-0" textClassName="text-sm" icon={<Icon as={Phone} size="xs" className="text-primary" />} onPress={() => void Linking.openURL(`tel:${r.guestPhone!.replace(/[^+0-9]/g, '')}`)} />
      ) : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <ChatButton thread={{ kind: 'stay', id: r._id }} label="Message guest" />
      {r.status === 'requested' ? (
        <Box className="flex-row gap-2">
          <Button title="Decline" variant="outline" className="flex-1" disabled={busy !== null} onPress={() => setDeclining(true)} />
          <Button
            title="Confirm"
            className="flex-1"
            loading={busy === 'yes'}
            disabled={busy !== null || r.checkIn < today}
            onPress={() => run('yes', () => respond({ resortBookingId: r._id, confirm: true }), 'Stay confirmed')}
          />
        </Box>
      ) : (
        <Box className="gap-2">
          <Input placeholder="Reply to the guest" value={reply} onChangeText={setReply} maxLength={1000} accessibilityLabel={`Reply to ${r.guestFirstName}`} />
          <Button
            title="Send reply"
            icon={<Icon as={MessageCircle} size="sm" className="text-white" />}
            loading={busy === 'reply'}
            disabled={!reply.trim() || busy !== null}
            onPress={() => run('reply', () => replyInquiry({ resortBookingId: r._id, reply }), 'Reply sent')}
          />
        </Box>
      )}
      <ConfirmDialog
        open={declining}
        tone="danger"
        icon={<Icon as={XCircle} size="xl" className="text-danger" />}
        title="Decline this request?"
        message={`${r.guestFirstName} is told the room is not available.`}
        confirmLabel="Decline"
        onConfirm={() => {
          setDeclining(false);
          run('no', () => respond({ resortBookingId: r._id, confirm: false }), 'Request declined');
        }}
        onClose={() => setDeclining(false)}
      />
    </Box>
  );
}

function Chip({ Glyph, text }: { Glyph: typeof Users; text: string }) {
  return (
    <Box className="flex-row items-center gap-1 rounded-full bg-white px-2.5 py-1">
      <Icon as={Glyph} size="2xs" className="text-muted" />
      <Text weight="semibold" className="text-[11px]">
        {text}
      </Text>
    </Box>
  );
}

function ConfirmedStays({ today }: { today: string }) {
  const money = useMoneyConfirmation();
  const convex = useConvex();
  const page = usePaginatedQuery(api.resorts.confirmedStayPage, {}, { initialNumItems: 15 });
  const completeStay = useMutation(api.resorts.completeStay);
  const requestPickup = useMutation(api.resorts.requestPickup);
  const notify = useNotify();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    setError(null);
    fn()
      .then(() => notify.success(ok))
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(null));
  };

  async function reviewPickup(resortBookingId: Id<'resortBookings'>) {
    const action = `p${resortBookingId}`;
    setBusy(action);
    setError(null);
    try {
      const expected = await convex.query(api.resorts.guestPickupQuote, { resortBookingId, today });
      money.confirm({
        title: 'Book this guest’s pickup?',
        message: `Kadao will bill your resort ${pesoExact(expected.total)} after the ride is completed and pay the driver. Your guest does not pay the driver.`,
        confirmLabel: 'Book pickup',
      }, () => act(action, () => requestPickup({ resortBookingId, expected }), 'Pick-up requested'));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  }
  const rows = page.results.filter((s) => s.completedAt === null);
  return (
    <SectionCard Icon={BedDouble} title="Confirmed stays" tone="success" index={4}>
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      {page.status !== 'LoadingFirstPage' && rows.length === 0 ? <Text className="text-sm text-muted">No upcoming stays.</Text> : null}
      {rows.map((s) => {
        const ready = s.checkOut <= today;
        return (
          <Box key={s._id} className="gap-2 border-t border-line pt-3">
            <Box className="flex-row items-center justify-between gap-2">
              <Text weight="bold" className="flex-1">
                {s.guestName ?? s.guestFirstName}
              </Text>
              <Badge label={ready ? 'Ready to complete' : 'Confirmed'} tone={ready ? 'warning' : 'primary'} />
            </Box>
            <Text className="text-xs text-muted">{`${s.roomName ?? 'Room'} · ${dayRange(s.checkIn, s.checkOut)}${s.depositPaid ? ' · deposit paid' : ''}`}</Text>
            <Box className="flex-row gap-2">
              {ready && !s.isManual && needsCheckInScan(s.checkIn) && !(s.checkedInAt !== null && s.checkOut < today) ? (
                <Text weight="semibold" className={`flex-1 text-sm ${s.checkedInAt !== null ? 'text-primary' : 'text-warning'}`}>
                  {s.checkedInAt !== null ? "Checked in · scan the guest's QR at check-out" : "Not checked in · scan the guest's QR"}
                </Text>
              ) : ready ? (
                <Button
                  title="Complete stay"
                  variant="outline"
                  className="min-h-10 flex-1"
                  textClassName="text-sm"
                  loading={busy === `c${s._id}`}
                  disabled={busy !== null}
                  icon={<Icon as={CheckCircle2} size="sm" className="text-ink" />}
                  onPress={() => money.confirm({
                    title: 'Complete this stay?',
                    message: 'Kadao will release any held deposit to your resort.',
                    confirmLabel: 'Complete stay',
                  }, () => act(`c${s._id}`, () => completeStay({ resortBookingId: s._id }), 'Stay completed'))}
                />
              ) : s.pickupStatus ? (
                <Badge label={PICKUP_STATUS[s.pickupStatus] ?? s.pickupStatus} />
              ) : !s.isManual && s.checkIn === today ? (
                <Button
                  title="Book a pick-up ride"
                  variant="outline"
                  className="min-h-10 flex-1"
                  textClassName="text-sm"
                  loading={busy === `p${s._id}`}
                  disabled={busy !== null}
                  icon={<Icon as={Car} size="sm" className="text-ink" />}
                  onPress={() => void reviewPickup(s._id)}
                />
              ) : null}
            </Box>
          </Box>
        );
      })}
      {page.status === 'CanLoadMore' ? <Button title="Show older stays" variant="ghost" onPress={() => page.loadMore(15)} /> : null}
      {money.dialog}
    </SectionCard>
  );
}
