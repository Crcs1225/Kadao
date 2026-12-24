import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import { ChatButton } from '@/features/chat/chat-button';
import { CANCEL_REASON, clockLabel, countOf, dayText, eventDepositValid, ownerEventWords } from '@kadao/core';
import { useMutation, usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { CalendarDays } from 'lucide-react-native';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, Chip, InfoNote, Input, LargeTitleScreen, LoadingState, SectionCard, SummaryRow, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';

import { useOwnerAction } from './use-owner-action';

type Event = FunctionReturnType<typeof api.restaurantEvents.inboxPage>['page'][number];

export function RestaurantEventsScreen() {
  const [open, setOpen] = useState(true);
  const today = manilaToday();
  const page = usePaginatedQuery(api.restaurantEvents.inboxPage, { today, open }, { initialNumItems: 10 });

  return (
    <LargeTitleScreen title="Events" sticky={
      <Box className="flex-row gap-2">
        <Chip label="Inquiries" selected={open} onPress={() => setOpen(true)} />
        <Chip label="Answered" selected={!open} onPress={() => setOpen(false)} />
      </Box>
    }>
      <Box className="gap-4 px-6">
        {page.status === 'LoadingFirstPage' ? <LoadingState /> : null}
        {page.status === 'Exhausted' && page.results.length === 0 ? <InfoNote>{open ? 'No inquiries yet.' : 'No answered inquiries yet.'}</InfoNote> : null}
        {page.results.map((event) => <EventCard key={event._id} event={event} today={today} />)}
        {page.status === 'CanLoadMore' || page.status === 'LoadingMore' ? (
          <Button title="Show more events" variant="outline" loading={page.status === 'LoadingMore'} onPress={() => page.loadMore(10)} />
        ) : null}
      </Box>
    </LargeTitleScreen>
  );
}

function EventCard({ event, today }: { event: Event; today: string }) {
  const money = useMoneyConfirmation();
  const answer = useMutation(api.restaurantEvents.answer);
  const complete = useMutation(api.restaurantEvents.complete);
  const cancel = useMutation(api.restaurantEvents.cancelByPlace);
  const { busy, error, run } = useOwnerAction();
  const [reply, setReply] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deposit, setDeposit] = useState('');
  const [decision, setDecision] = useState<'accept' | 'decline' | null>(null);
  const words = ownerEventWords({ status: event.status, completed: event.completedAt !== null });
  const amount = Math.round(Number(deposit) * 100);
  const validDeposit = /^\d*(\.\d{1,2})?$/.test(deposit) && eventDepositValid(amount);

  return (
    <SectionCard Icon={CalendarDays} title={event.occasion} right={<Badge label={words.label} tone={words.tone} />}>
      <Text weight="bold">{dayText(event.date)} at {clockLabel(event.time)}</Text>
      <Text className="text-sm text-muted">{event.guestFirstName} · {countOf(event.guests, 'guest')}</Text>
      {event.message ? <InfoNote>{event.message}</InfoNote> : null}
      {event.reply ? <SummaryRow label="Your reply" value={event.reply} /> : null}
      <ChatButton thread={{ kind: 'event', id: event._id }} label="Message customer" />
      {event.deposit ? <SummaryRow label={event.depositDue ? 'Deposit due' : 'Deposit'} value={pesoExact(event.deposit)} /> : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      {event.status === 'requested' && decision === null ? (
        <Box className="flex-row gap-2">
          <Button title="Decline" variant="outline" className="flex-1" onPress={() => setDecision('decline')} />
          <Button title="Accept" className="flex-1" onPress={() => setDecision('accept')} />
        </Box>
      ) : null}
      {event.status === 'requested' && decision !== null ? (
        <>
          <Input accessibilityLabel="Reply to guest" placeholder={decision === 'accept' ? 'Terms and reply to guest' : 'Reason for declining'} value={reply} onChangeText={setReply} maxLength={1000} />
          {decision === 'accept' ? <Input accessibilityLabel="Deposit in pesos" placeholder="Deposit in pesos (optional)" keyboardType="decimal-pad" value={deposit} onChangeText={setDeposit} /> : null}
          <Button title={decision === 'accept' ? 'Confirm acceptance' : 'Confirm decline'} loading={busy === 'answer'} disabled={reply.trim().length < 3 || (decision === 'accept' && !validDeposit)}
            onPress={() => void run('answer', () => answer({ eventId: event._id, accept: decision === 'accept', reply, deposit: decision === 'accept' ? amount : 0 }))} />
          <Button title="Back to inquiry" variant="ghost" disabled={busy !== null} onPress={() => setDecision(null)} />
        </>
      ) : null}
      {event.status === 'accepted' && !event.completedAt ? (
        <>
          {event.date <= today ? (
            <Button title="Mark event complete" loading={busy === 'complete'} disabled={busy !== null} onPress={() => money.confirm({
              title: 'Complete this event?',
              message: event.deposit > 0 ? `Kadao will release any paid deposit of ${pesoExact(event.deposit)} to the restaurant.` : 'This marks the event complete.',
              confirmLabel: 'Complete event',
            }, () => { void run('complete', () => complete({ eventId: event._id })); })} />
          ) : null}
          {cancelling ? (
            <>
              <InfoNote>Any paid deposit will be refunded.</InfoNote>
              <Input accessibilityLabel="Cancellation reason" placeholder="Cancellation reason" value={cancelReason} onChangeText={setCancelReason} maxLength={CANCEL_REASON.max} />
              <Button title="Confirm cancellation" loading={busy === 'cancel'} disabled={busy !== null || cancelReason.trim().length < 3}
                onPress={() => money.confirm({
                  title: 'Cancel this event?',
                  message: 'Kadao will return any paid deposit and fee to the customer through the original payment method and Kadao credit, as applicable.',
                  confirmLabel: 'Cancel event',
                }, () => { void run('cancel', () => cancel({ eventId: event._id, reason: cancelReason })); })} />
              <Button title="Keep event" variant="ghost" disabled={busy !== null} onPress={() => setCancelling(false)} />
            </>
          ) : <Button title="Cancel event" variant="outline" disabled={busy !== null} onPress={() => setCancelling(true)} />}

        </>
      ) : null}
      {money.dialog}
    </SectionCard>
  );
}
