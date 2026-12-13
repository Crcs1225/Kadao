import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { closedNote } from '@kadao/core';
import { useAction, useMutation, usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, Card, Chip, EmptyState, ErrorText, Header, Input, Loading, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { manilaToday, whenLabel } from '@/lib/time';
import { ChatButton } from '@/features/chat/chat-button';

type Stay = FunctionReturnType<typeof api.resorts.myStayPage>['page'][number];

/** The guest's stays: pay the deposit, ask for a refund, cancel, review. Same rules as the web. */
export function MyStaysScreen() {
  const { results, status, loadMore } = usePaginatedQuery(api.resorts.myStayPage, {}, { initialNumItems: 15 });
  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(15) : undefined} header={<Header title="My stays" />}>
      <Box className="gap-4 px-6">
        {status === 'LoadingFirstPage' ? <Loading /> : null}
        {status !== 'LoadingFirstPage' && results.length === 0 ? (
          <EmptyState title="No stays yet" body="Request a room at a resort, hotel or transient. The place confirms, then you pay the deposit here." />
        ) : null}
        {results.map((s) => <StayCard key={s._id} s={s} />)}
        {status === 'CanLoadMore' ? <Button title="Show older stays" variant="outline" onPress={() => loadMore(15)} /> : null}
        <Button title="Find a stay" variant="ghost" onPress={() => router.push('/tourist/resorts')} />
      </Box>
    </Screen>
  );
}

function StayCard({ s }: { s: Stay }) {
  const cancel = useMutation(api.resorts.cancelStay);
  const [error, setError] = useState<string | null>(null);
  const done = s.completedAt !== null;
  const label = done ? 'Completed' : s.status.charAt(0).toUpperCase() + s.status.slice(1);
  return (
    <Card className="gap-2">
      <Box className="flex-row items-center justify-between gap-2">
        <Text weight="bold" className="flex-1 text-base">{s.resortName}</Text>
        <Badge label={label} tone={s.status === 'confirmed' ? 'success' : s.status === 'requested' ? 'warning' : 'neutral'} />
      </Box>
      <Text className="text-sm text-muted">
        {s.roomName ?? 'General inquiry'}
        {s.roomName ? ` · ${s.checkIn} to ${s.checkOut}` : ''}
        {s.guests ? ` · ${s.guests} guests` : ''}
      </Text>
      {s.stayPrice ? <Text weight="bold" className="text-sm">{pesoExact(s.stayPrice.total)}</Text> : null}
      {s.closed ? <Text className="rounded-xl bg-warning-soft p-3 text-sm">{closedNote(s.closed, s.resortName)}{s.closed.by === 'partner' && s.depositPaid ? ' You get back everything you paid.' : ''}</Text> : null}
      {s.answerBy ? <Text className="text-sm text-muted">The place has until {whenLabel(s.answerBy)} to answer.</Text> : null}
      {s.reply ? <Text className="rounded-xl bg-cream p-3 text-sm">{s.resortName}: {s.reply}</Text> : null}
      {s.reviewStatus ? <Text className="text-xs text-muted">Review {s.reviewStatus === 'pending' ? 'awaiting moderation' : s.reviewStatus}.</Text> : null}
      {s.depositDue && s.stayQuote ? (
        <Button title={`Pay deposit ${pesoExact(s.stayQuote.dueNow)}`} onPress={() => router.push({ pathname: '/tourist/resorts/checkout/[stayId]', params: { stayId: s._id } })} />
      ) : null}
      {s.depositPaid && s.status === 'confirmed' && !done ? (
        <Text className="text-sm text-success">Deposit paid. Pay the rest{s.stayQuote ? ` (${pesoExact(s.stayQuote.dueAtCheckIn)})` : ''} at check-in.</Text>
      ) : null}
      {s.depositPaid ? <StayRefund stayId={s._id} refund={s.refund} canAsk={s.status === 'confirmed' && !done && s.checkOut >= manilaToday()} /> : null}
      {s.canCancel ? (
        <Button
          title={s.status === 'confirmed' ? 'Cancel stay' : 'Withdraw request'}
          variant="outline"
          onPress={() => {
            Alert.alert(s.status === 'confirmed' ? 'Cancel this stay?' : 'Withdraw this request?', undefined, [
              { text: 'Keep it', style: 'cancel' },
              { text: 'Yes', style: 'destructive', onPress: () => { setError(null); cancel({ resortBookingId: s._id }).catch((e: unknown) => setError(errorMessage(e))); } },
            ]);
          }}
        />
      ) : null}
      {s.status !== 'declined' && s.status !== 'cancelled' ? <ChatButton thread={{ kind: 'stay', id: s._id }} label={`Message ${s.resortName}`} /> : null}
      {s.canReview ? <StayReview stayId={s._id} /> : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** Q22: a paid deposit comes back only if the Kadao admin approves the guest's request. */
function StayRefund({ stayId, refund, canAsk }: { stayId: Id<'resortBookings'>; refund: Stay['refund']; canAsk: boolean }) {
  const request = useMutation(api.stayRefunds.request);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (refund?.status === 'requested') {
    return <Text className="rounded-xl bg-warning-soft p-3 text-sm">Refund requested. Kadao is checking with the place and will tell you the decision.</Text>;
  }
  if (refund?.status === 'approved') {
    return (
      <Text className="rounded-xl bg-success-soft p-3 text-sm">
        Refund approved: {refund.amount !== null ? `${pesoExact(refund.amount)} went back to how you paid` : 'your payment went back to how you paid'} and the stay is cancelled. {refund.note ?? ''}
      </Text>
    );
  }
  return (
    <Box className="gap-2">
      {refund?.status === 'rejected' ? <Text className="rounded-xl bg-cream p-3 text-sm">Refund not approved: {refund.note ?? ''} The stay is still booked.</Text> : null}
      {canAsk && refund?.status !== 'rejected' ? (
        open ? (
          <Box className="gap-2">
            <Input placeholder="Why do you need to cancel? (10+ characters)" value={reason} onChangeText={setReason} maxLength={500} multiline accessibilityLabel="Reason" />
            <Text className="text-xs text-muted">{"Kadao checks with the place first. If approved, the stay is cancelled and all or part of what you paid goes back to how you paid, depending on the place's policy."}</Text>
            <Button
              title="Ask for a refund"
              loading={busy}
              disabled={reason.trim().length < 10}
              onPress={() => {
                setBusy(true);
                setError(null);
                request({ resortBookingId: stayId, reason })
                  .then(() => setOpen(false), (e: unknown) => setError(errorMessage(e)))
                  .finally(() => setBusy(false));
              }}
            />
            <Button title="Back" variant="ghost" onPress={() => setOpen(false)} />
            <ErrorText>{error}</ErrorText>
          </Box>
        ) : (
          <Button title="Cancel and ask for a refund" variant="outline" onPress={() => setOpen(true)} />
        )
      ) : null}
    </Box>
  );
}

function StayReview({ stayId }: { stayId: Id<'resortBookings'> }) {
  const send = useAction(api.resorts.submitStayReview);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Box className="gap-2 border-t border-line pt-3">
      <Text weight="bold">Write a review</Text>
      <Box className="flex-row flex-wrap gap-2">
        {[1, 2, 3, 4, 5].map((n) => <Chip key={n} label={`${n} ★`} selected={rating === n} onPress={() => setRating(n)} />)}
      </Box>
      <Input placeholder="Your review" value={comment} onChangeText={setComment} maxLength={2000} multiline accessibilityLabel="Your review" />
      <Text className="text-xs text-muted">Reviews are checked before they are published. Photos can be added on the website.</Text>
      <Button
        title="Submit review"
        loading={busy}
        disabled={rating === 0 || comment.trim().length === 0}
        onPress={() => {
          setBusy(true);
          setError(null);
          send({ stayId, rating, comment, photos: [] })
            .catch((e: unknown) => setError(errorMessage(e)))
            .finally(() => setBusy(false));
        }}
      />
      <ErrorText>{error}</ErrorText>
    </Box>
  );
}
