import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { closedNote, dayText } from '@kadao/core';
import { useMutation, usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { ChipRow, SummaryRow, Badge, Button, Card, Chip, EmptyState, ErrorText, Header, Input, Loading, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { clockLabel, whenLabel } from '@/lib/time';
import { CheckInPassButton } from '@/features/check-in/check-in-pass';

type Booking = FunctionReturnType<typeof api.guides.touristHistory>['page'][number];
type Filter = 'all' | Booking['status'];

const STATUS: Record<Booking['status'], { label: string; tone: 'warning' | 'success' | 'neutral' | 'primary' }> = {
  requested: { label: 'Waiting for the guide', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  completed: { label: 'Done', tone: 'primary' },
};

/** The tourist's guide requests and tours: cancel before the day, rate after it. */
export function MyGuideToursScreen() {
  const [filter, setFilter] = useState<Filter>('all');
  const { results, status, loadMore } = usePaginatedQuery(api.guides.touristHistory, { status: filter }, { initialNumItems: 12 });
  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(12) : undefined} header={<Header title="Your guide tours" />}>
      <Box className="gap-4 px-6">
        <ChipRow>
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          {(Object.keys(STATUS) as Booking['status'][]).map((s) => <Chip key={s} label={STATUS[s].label} selected={filter === s} onPress={() => setFilter(s)} />)}
        </ChipRow>
        {status === 'LoadingFirstPage' ? <Loading /> : null}
        {status !== 'LoadingFirstPage' && results.length === 0 ? <EmptyState inset={false} title="No guide tours yet" body="Pick a guide and an open day." /> : null}
        {results.map((b) => <TourCard key={b._id} b={b} />)}
        {status === 'CanLoadMore' ? <Button title="Show older tours" variant="outline" onPress={() => loadMore(12)} /> : null}
        <Button title="Find a guide" variant="ghost" onPress={() => router.push('/tourist/guides')} />
      </Box>
    </Screen>
  );
}

function TourCard({ b }: { b: Booking }) {
  const cancel = useMutation(api.guides.cancel);
  const money = useMoneyConfirmation();
  const review = useMutation(api.guides.review);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Accepted is not confirmed until Kadao's fee is paid.
  const s = b.feeDue ? { label: 'Fee to pay', tone: 'warning' as const } : b.status === 'accepted' ? { label: 'Confirmed', tone: 'success' as const } : STATUS[b.status];
  const canCancel = b.canCancel;
  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn().catch((e: unknown) => setError(errorMessage(e))).finally(() => setBusy(false));
  };
  const id = b._id as Id<'guideBookings'>;
  return (
    <Card className="gap-2">
      <Box className="flex-row items-center justify-between gap-2">
        <Text weight="bold" className="flex-1 text-base">{b.guideName}</Text>
        <Badge label={s.label} tone={s.tone} />
      </Box>
      <Text className="text-sm text-muted">{dayText(b.date)} · {clockLabel(b.startTime)} · {b.groupSize} pax</Text>
      <Box className="gap-1 rounded-xl bg-cream p-3">
        {b.quote.lines.map((l) => (
          <SummaryRow key={l.label} label={l.label} value={pesoExact(l.amount)} />
        ))}
        <Box className="border-t border-line pt-1"><SummaryRow strong label="Total" hint="Cash to the guide on the day" value={pesoExact(b.quote.total)} /></Box>
      </Box>
      {b.closed ? <Text className="rounded-xl bg-warning-soft p-3 text-sm">{closedNote(b.closed, b.guideName)}</Text> : null}
      {b.answerBy ? <Text className="text-sm text-muted">The guide has until {whenLabel(b.answerBy)} to answer.</Text> : null}
      {b.itinerary ? <Text className="rounded-xl bg-primary-soft p-3 text-sm">Plan from your guide: {b.itinerary}</Text> : null}
      <ErrorText>{error}</ErrorText>
      {b.feeDue && b.payBy ? (
        <Box className="gap-2 rounded-xl bg-warning-soft p-3">
          <Text className="text-sm">{`Pay Kadao's ${pesoExact(b.fee)} booking fee by ${whenLabel(b.payBy)} to confirm this tour, or it is cancelled.`}</Text>
          <Button title={`Pay ${pesoExact(b.fee)} fee`} onPress={() => router.push(`/tourist/guides/checkout/${b._id}`)} />
        </Box>
      ) : b.feePaid && b.status === 'accepted' ? <Text className="text-sm text-muted">{`Kadao's ${pesoExact(b.fee)} booking fee is paid. The tour is confirmed.`}</Text> : null}
      {b.status === 'accepted' && !b.feeDue ? <CheckInPassButton kind="tour" bookingId={b._id} /> : null}
      {canCancel && b.checkedInAt === null ? <Button title={b.status === 'accepted' ? 'Cancel tour' : 'Withdraw request'} variant="outline" loading={busy} onPress={() => money.confirm({
        title: b.status === 'accepted' ? 'Cancel this guided tour?' : 'Withdraw this request?',
        message: 'If you paid the booking fee, Kadao applies the cancellation policy. Any eligible refund goes back to how you paid.',
        confirmLabel: b.status === 'accepted' ? 'Cancel tour' : 'Withdraw request',
      }, () => act(() => cancel({ guideBookingId: id })))} /> : null}
      {b.status === 'completed' ? (
        b.myRating !== null ? <Text className="text-sm text-muted">You rated this tour {'★'.repeat(b.myRating)}</Text> : (
          <Box className="gap-2 border-t border-line pt-3">
            <Text weight="semibold">{`How was your tour with ${b.guideName.split(' ')[0]}?`}</Text>
            <Box className="flex-row flex-wrap gap-2">{[1, 2, 3, 4, 5].map((n) => <Chip key={n} label={`${n} ★`} selected={rating === n} onPress={() => setRating(n)} />)}</Box>
            <Input placeholder="Anything to add? (optional)" value={comment} onChangeText={setComment} maxLength={500} multiline accessibilityLabel="Comment" />
            <Button title="Send rating" loading={busy} disabled={rating === 0} onPress={() => act(() => review({ guideBookingId: id, rating, comment }))} />
          </Box>
        )
      ) : null}
      {money.dialog}
    </Card>
  );
}
