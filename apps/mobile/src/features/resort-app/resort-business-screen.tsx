import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { BarChart3, Check, ListChecks, MessageSquareQuote, Percent, Star } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Icon, InfoNote, Input, LargeTitleScreen, LoadingState, ProgressRing, SectionCard, SummaryRow, Text, useNotify } from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage, pesoExact, shortDateTime } from '@/lib/format';
import { manilaToday } from '@/lib/time';

/** Stay owner app, Business: setup checklist, takings, deposit, reviews with replies. */
export function ResortBusinessScreen() {
  const today = manilaToday();
  const biz = useQuery(api.businessDashboard.resort, { today });
  // The dashboard needs a linked place (it errors without one), so it waits for the summary.
  const d = useQuery(api.resorts.dashboard, biz ? { onDate: today } : 'skip');
  if (biz === undefined || (biz && d === undefined)) return <LargeTitleScreen title="Business"><LoadingState /></LargeTitleScreen>;
  if (!biz || !d) return <LargeTitleScreen title="Business"><View className="px-6"><InfoNote>Set up your stay in the web console from Account.</InfoNote></View></LargeTitleScreen>;
  const done = biz.setup.filter((s) => s.done).length;
  const max = Math.max(1, ...biz.takings.byDay.map((b: { amount: number }) => b.amount));

  return (
    <LargeTitleScreen title="Business" subtitle={`${biz.resort.rating.toFixed(1)} ★ · ${biz.resort.ratingCount} reviews · ${biz.monthBookings} bookings this month`}>
      <View className="gap-5 px-6 pt-2">
        {done < biz.setup.length ? (
          <SectionCard Icon={ListChecks} title="Finish your listing" index={1}>
            <View className="flex-row items-center gap-4">
              <ProgressRing value={done / biz.setup.length} size={60} stroke={7}>
                <Text weight="extrabold">{`${done}/${biz.setup.length}`}</Text>
              </ProgressRing>
              <Text className="flex-1 text-xs text-muted">Complete these on the web console so guests can book you online.</Text>
            </View>
            {biz.setup.map((s) => (
              <View key={s.key} className="flex-row items-center gap-3">
                <View className={cn('h-6 w-6 items-center justify-center rounded-full', s.done ? 'bg-success' : 'border-2 border-line')}>
                  {s.done ? <Icon as={Check} size="2xs" className="text-white" /> : null}
                </View>
                <Text className={cn('flex-1 text-sm', s.done && 'text-muted line-through')}>{s.label}</Text>
              </View>
            ))}
          </SectionCard>
        ) : null}

        <SectionCard Icon={BarChart3} title="Takings" tone="success" index={2}>
          <View className="h-28 flex-row items-end gap-1.5">
            {biz.takings.byDay.map((b: { date: string; amount: number }) => (
              <View key={b.date} className="flex-1 items-center gap-1">
                <View className="w-full rounded-t-md bg-primary" style={{ height: Math.max(4, (b.amount / max) * 88), opacity: b.amount ? 1 : 0.25 }} />
                <Text className="text-[9px] text-faint">{b.date.slice(8)}</Text>
              </View>
            ))}
          </View>
          <SummaryRow label="Paid out to you" value={pesoExact(biz.takings.released)} />
          <SummaryRow label="Held until stays end" value={pesoExact(biz.takings.held)} />
          {biz.takings.refunds ? <SummaryRow label="Refunded to guests" value={pesoExact(biz.takings.refunds)} /> : null}
        </SectionCard>

        <DepositCard current={d.resort.depositPercent} />
        <Reviews />
      </View>
    </LargeTitleScreen>
  );
}

function DepositCard({ current }: { current: number | null }) {
  const save = useMutation(api.resorts.setDepositPercent);
  const notify = useNotify();
  const [value, setValue] = useState(current === null ? '' : String(current));
  const [busy, setBusy] = useState(false);
  const n = Number(value);
  const valid = value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 100;
  return (
    <SectionCard Icon={Percent} title="Deposit for online bookings" tone="accent" index={3}>
      <Text className="text-xs text-muted">{`Guests pay this share online after you confirm, plus Kadao's booking fee; the rest at check-in.${current === null ? ' Not set: the town default applies.' : ''}`}</Text>
      <View className="flex-row items-center gap-2">
        <View className="flex-1">
          <Input placeholder="Percent, 0 to 100" keyboardType="number-pad" value={value} onChangeText={setValue} accessibilityLabel="Deposit percent" />
        </View>
        <Button
          title="Save"
          className="px-6"
          disabled={!valid}
          loading={busy}
          onPress={() => {
            setBusy(true);
            save({ depositPercent: n })
              .then(() => notify.success('Deposit saved', 'Applies to new requests.'))
              .catch((e: unknown) => notify.error('Could not save', errorMessage(e)))
              .finally(() => setBusy(false));
          }}
        />
      </View>
    </SectionCard>
  );
}

function Reviews() {
  const page = usePaginatedQuery(api.resortReviews.mine, {}, { initialNumItems: 10 });
  return (
    <SectionCard Icon={MessageSquareQuote} title="Guest reviews" index={4}>
      {page.status !== 'LoadingFirstPage' && page.results.length === 0 ? <Text className="text-sm text-muted">Reviews from guests appear here.</Text> : null}
      {page.results.map((r) => (
        <ReviewRow key={r.id} r={r} />
      ))}
      {page.status === 'CanLoadMore' ? <Button title="Show older reviews" variant="ghost" onPress={() => page.loadMore(10)} /> : null}
    </SectionCard>
  );
}

function ReviewRow({ r }: { r: { id: string; rating: number; comment: string; createdAt: number; reply: string | null } }) {
  const reply = useMutation(api.resortReviews.reply);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View className="gap-2 rounded-field bg-cream p-4">
      <View className="flex-row items-center gap-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <Star key={i} size={14} color={colors.star} fill={i < r.rating ? colors.star : 'transparent'} />
        ))}
        <Text className="ml-2 text-xs text-muted">{shortDateTime(r.createdAt)}</Text>
      </View>
      {r.comment ? <Text className="text-sm">{`“${r.comment}”`}</Text> : null}
      {r.reply ? (
        <View className="rounded-input bg-white p-3">
          <Text weight="bold" className="text-[11px] uppercase tracking-wider text-muted">
            Your reply
          </Text>
          <Text className="text-sm">{r.reply}</Text>
        </View>
      ) : open ? (
        <View className="gap-2">
          <Input placeholder="Your public reply" value={text} maxLength={600} onChangeText={setText} accessibilityLabel="Your reply" />
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <Button
            title="Send reply"
            disabled={text.trim().length < 2}
            onPress={() => {
              setError(null);
              reply({ reviewId: r.id as never, reply: text }).catch((e: unknown) => setError(errorMessage(e)));
            }}
          />
        </View>
      ) : (
        <Button title="Reply" variant="ghost" className="min-h-9 self-start px-0" textClassName="text-sm" onPress={() => setOpen(true)} />
      )}
    </View>
  );
}
