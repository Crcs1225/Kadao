import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { useState } from 'react';
import { colors } from '@kadao/ui';
import { Map, Star } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { Avatar, Badge, Button, Card, Chip, EmptyState, Header, InfoNote, Input, ListSkeleton, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';

type Booking = FunctionReturnType<typeof api.guides.touristHistory>['page'][number];
type Filter = 'all' | Booking['status'];

const STATUS: Record<Booking['status'], { label: string; tone: 'warning' | 'success' | 'neutral' | 'primary' }> = {
  requested: { label: 'Waiting for the guide', tone: 'warning' },
  accepted: { label: 'Confirmed', tone: 'success' },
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
      <View className="gap-4 px-6">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          {(Object.keys(STATUS) as Booking['status'][]).map((s) => (
            <Chip key={s} label={STATUS[s].label} selected={filter === s} onPress={() => setFilter(s)} />
          ))}
        </ScrollView>
        {status === 'LoadingFirstPage' ? <ListSkeleton /> : null}
        {status !== 'LoadingFirstPage' && results.length === 0 ? (
          <EmptyState Icon={Map} title="No guide tours yet" body="Pick a certified guide and an open day." />
        ) : null}
        {results.map((b, i) => (
          <TourCard key={b._id} b={b} index={i} />
        ))}
        {status === 'CanLoadMore' ? <Button title="Show older tours" variant="outline" onPress={() => loadMore(12)} /> : null}
        <Button title="Find a guide" variant="ghost" onPress={() => router.push('/tourist/guides')} />
      </View>
    </Screen>
  );
}

function TourCard({ b, index }: { b: Booking; index: number }) {
  const cancel = useMutation(api.guides.cancel);
  const review = useMutation(api.guides.review);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = STATUS[b.status];
  const canCancel = (b.status === 'requested' || b.status === 'accepted') && b.date >= manilaToday();
  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn()
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(false));
  };
  const id = b._id as Id<'guideBookings'>;
  return (
    <Card index={index} className="gap-3">
      <View className="flex-row items-center gap-3">
        <Avatar name={b.guideName} size={44} />
        <View className="flex-1">
          <Text weight="bold" className="text-base">
            {b.guideName}
          </Text>
          <Text className="text-xs text-muted">{`${b.date} · ${b.startTime} · ${b.groupSize} pax`}</Text>
        </View>
        <Badge label={s.label} tone={s.tone} />
      </View>
      <View className="gap-1 rounded-input bg-cream p-3">
        {b.quote.lines.map((l) => (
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
          <Text weight="bold" className="text-sm">
            {pesoExact(b.quote.total)}
          </Text>
        </View>
      </View>
      {b.itinerary ? <InfoNote>{`Plan from your guide: ${b.itinerary}`}</InfoNote> : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      {canCancel ? (
        <Button
          title={b.status === 'accepted' ? 'Cancel tour' : 'Withdraw request'}
          variant="outline"
          loading={busy}
          onPress={() => act(() => cancel({ guideBookingId: id }))}
        />
      ) : null}
      {b.status === 'completed' ? (
        b.myRating !== null ? (
          <Text className="text-sm text-muted">You rated this tour {'★'.repeat(b.myRating)}</Text>
        ) : (
          <View className="gap-2 border-t border-line pt-3">
            <Text weight="semibold">{`How was your tour with ${b.guideName.split(' ')[0]}?`}</Text>
            <View className="flex-row gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} onPress={() => setRating(n)} hitSlop={6}>
                  <Star size={30} color={colors.star} fill={n <= rating ? colors.star : 'transparent'} />
                </Pressable>
              ))}
            </View>
            <Input placeholder="Anything to add? (optional)" value={comment} onChangeText={setComment} maxLength={500} multiline accessibilityLabel="Comment" />
            <Button title="Send rating" loading={busy} disabled={rating === 0} onPress={() => act(() => review({ guideBookingId: id, rating, comment }))} />
          </View>
        )
      ) : null}
    </Card>
  );
}
