import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { closedNote, countOf, dayRange } from '@kadao/core';
import { useAction, useMutation, usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { useState } from 'react';
import { Hotel, Star, XCircle } from 'lucide-react-native';
import { colors } from '@kadao/ui';
import { Pressable, View } from 'react-native';

import { Badge, Button, Card, ConfirmDialog, EmptyState, Header, Icon, InfoNote, Input, ListSkeleton, Screen, SummaryRow, Text } from '@/components/ui';
import { ReceiptButton } from '@/features/booking/receipt-button';
import { ChatButton } from '@/features/chat/chat-button';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { manilaToday, whenLabel } from '@/lib/time';
import { CheckInPassButton } from '@/features/check-in/check-in-pass';

type Stay = FunctionReturnType<typeof api.resorts.myStayPage>['page'][number];

/** The guest's stays: pay the deposit, ask for a refund, cancel, review. Same rules as the web. */
export function MyStaysScreen() {
  const { results, status, loadMore } = usePaginatedQuery(api.resorts.myStayPage, {}, { initialNumItems: 15 });
  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(15) : undefined} header={<Header title="My stays" />}>
      <View className="gap-4 px-6">
        {status === 'LoadingFirstPage' ? <ListSkeleton /> : null}
        {status !== 'LoadingFirstPage' && results.length === 0 ? (
          <EmptyState
            Icon={Hotel}
            title="No stays yet"
            body="Request a room at a resort, hotel or transient. The place confirms, then you pay the deposit here."
          />
        ) : null}
        {results.map((s, i) => (
          <StayCard key={s._id} s={s} index={i} />
        ))}
        {status === 'CanLoadMore' ? <Button title="Show older stays" variant="outline" onPress={() => loadMore(15)} /> : null}
        <Button title="Find a stay" variant="ghost" onPress={() => router.push('/tourist/resorts')} />
      </View>
    </Screen>
  );
}

function StayCard({ s, index }: { s: Stay; index: number }) {
  const t = useT();
  const cancel = useMutation(api.resorts.cancelStay);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { pickupBookingId } = s;
  const done = s.completedAt !== null;
  const label = done ? 'Completed' : s.status.charAt(0).toUpperCase() + s.status.slice(1);
  return (
    <Card index={index} className="gap-3">
      <View className="flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-input bg-accent">
          <Icon as={Hotel} size="lg" className="text-ink" />
        </View>
        <Text weight="bold" className="flex-1 text-base">
          {s.resortName}
        </Text>
        <Badge label={label} tone={s.status === 'confirmed' ? 'success' : s.status === 'requested' ? 'warning' : 'neutral'} />
      </View>
      <Text className="text-sm text-muted">
        {s.roomName ?? 'General inquiry'}
        {s.roomName ? ` · ${dayRange(s.checkIn, s.checkOut)}` : ''}
        {s.guests ? ` · ${countOf(s.guests, 'guest')}` : ''}
      </Text>
      {!s.roomName && s.message ? <Text className="text-sm text-muted">{s.message}</Text> : null}
      {pickupBookingId ? (
        <Button title={t('View resort pick-up')} variant="outline"
          onPress={() => router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: pickupBookingId } })} />
      ) : null}
      {s.stayPrice ? <SummaryRow label="Stay total" value={pesoExact(s.stayPrice.total)} /> : null}
      {s.closed ? (
        <InfoNote tone="warning">{`${closedNote(s.closed, s.resortName)}${s.closed.by === 'partner' && s.depositPaid ? ' You get back everything you paid.' : ''}`}</InfoNote>
      ) : null}
      {s.answerBy ? <Text className="text-sm text-muted">{`The place has until ${whenLabel(s.answerBy)} to answer.`}</Text> : null}
      {s.reply ? <InfoNote>{`${s.resortName}: ${s.reply}`}</InfoNote> : null}
      {s.reviewStatus ? <Text className="text-xs text-muted">Review {s.reviewStatus === 'pending' ? 'awaiting moderation' : s.reviewStatus}.</Text> : null}
      {s.depositDue && s.stayQuote ? (
        <Button
          title={`Pay deposit ${pesoExact(s.stayQuote.dueNow)}`}
          onPress={() => router.push({ pathname: '/tourist/resorts/checkout/[stayId]', params: { stayId: s._id } })}
        />
      ) : null}
      {s.depositPaid && s.status === 'confirmed' && !done ? (
        <InfoNote tone="success">{`Deposit paid. Pay the rest${s.stayQuote ? ` (${pesoExact(s.stayQuote.dueAtCheckIn)})` : ''} at check-in.`}</InfoNote>
      ) : null}
      {s.status === 'confirmed' && !done && s.roomName && (s.depositPaid || !s.stayQuote) && s.checkOut >= manilaToday()
        ? <>{s.checkedInAt !== null ? <InfoNote tone="success">Checked in. Show the same QR at check-out.</InfoNote> : null}<CheckInPassButton kind="stay" bookingId={s._id} /></>
        : null}
      {s.depositPaid ? <StayRefund stayId={s._id} refund={s.refund} canAsk={s.status === 'confirmed' && !done && s.checkOut >= manilaToday()} /> : null}
      {s.depositPaid ? <ReceiptButton kind="stay" transactionId={s._id} /> : null}
      {s.status !== 'declined' && s.status !== 'cancelled' ? <ChatButton thread={{ kind: 'stay', id: s._id }} label={`Message ${s.resortName}`} /> : null}
      {s.canCancel ? (
        <Button
          title={s.status === 'confirmed' ? 'Cancel stay' : 'Withdraw request'}
          variant="outline"
          textClassName="text-danger"
          onPress={() => setConfirming(true)}
        />
      ) : null}
      {s.canReview ? <StayReview stayId={s._id} /> : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <ConfirmDialog
        open={confirming}
        tone="danger"
        icon={<Icon as={XCircle} size="xl" className="text-danger" />}
        title={s.status === 'confirmed' ? 'Cancel this stay?' : 'Withdraw this request?'}
        message={s.status === 'confirmed' ? "Cancelling follows the place's own terms." : 'The place will no longer see your request.'}
        confirmLabel="Yes, cancel"
        onConfirm={() => {
          setConfirming(false);
          setError(null);
          cancel({ resortBookingId: s._id }).catch((e: unknown) => setError(errorMessage(e)));
        }}
        onClose={() => setConfirming(false)}
      />
    </Card>
  );
}

/** Q22: a paid deposit comes back only if the Kadao admin approves the guest's request. */
function StayRefund({ stayId, refund, canAsk }: { stayId: Id<'resortBookings'>; refund: Stay['refund']; canAsk: boolean }) {
  const confirmation = useMoneyConfirmation();
  const request = useMutation(api.stayRefunds.request);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (refund?.status === 'requested') {
    return <InfoNote tone="warning">Refund requested. Kadao is checking with the place and will tell you the decision.</InfoNote>;
  }
  if (refund?.status === 'approved') {
    return (
      <InfoNote tone="success">
        {`Refund approved: ${refund.amount !== null ? `${pesoExact(refund.amount)} went back to how you paid` : 'your payment went back to how you paid'} and the stay is cancelled. ${refund.note ?? ''}`}
      </InfoNote>
    );
  }
  return (
    <View className="gap-2">
      {refund?.status === 'rejected' ? <InfoNote tone="error">{`Refund not approved: ${refund.note ?? ''} The stay is still booked.`}</InfoNote> : null}
      {canAsk && refund?.status !== 'rejected' ? (
        open ? (
          <View className="gap-2">
            <Input
              placeholder="Why do you need to cancel? (10+ characters)"
              value={reason}
              onChangeText={setReason}
              maxLength={500}
              multiline
              accessibilityLabel="Reason"
            />
            <Text className="text-xs text-muted">
              {
                "Kadao checks with the place first. If approved, the stay is cancelled and all or part of what you paid goes back to how you paid, depending on the place's policy."
              }
            </Text>
            <Button
              title="Ask for a refund"
              loading={busy}
              disabled={reason.trim().length < 10}
              onPress={() => confirmation.confirm({
                title: 'Send refund request?',
                message: "Kadao will review the request with the resort. If approved, the stay is cancelled and the refund returns to how you paid.",
                confirmLabel: 'Request refund',
              }, () => {
                setBusy(true);
                setError(null);
                request({ resortBookingId: stayId, reason })
                  .then(
                    () => setOpen(false),
                    (e: unknown) => setError(errorMessage(e)),
                  )
                  .finally(() => setBusy(false));
              })}
            />
            <Button title="Back" variant="ghost" onPress={() => setOpen(false)} />
            {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          </View>
        ) : (
          <Button title="Cancel and ask for a refund" variant="outline" onPress={() => setOpen(true)} />
        )
      ) : null}
      {confirmation.dialog}
    </View>
  );
}

function StayReview({ stayId }: { stayId: Id<'resortBookings'> }) {
  const send = useAction(api.resorts.submitStayReview);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View className="gap-2 border-t border-line pt-3">
      <Text weight="bold">Write a review</Text>
      <View className="flex-row gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} onPress={() => setRating(n)} hitSlop={6}>
            <Star size={30} color={colors.star} fill={n <= rating ? colors.star : 'transparent'} />
          </Pressable>
        ))}
      </View>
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
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
    </View>
  );
}
