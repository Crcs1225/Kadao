import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { Car, CalendarCheck, ChevronRight, Hotel, Map, PartyPopper, Route, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { LinearTransition } from 'react-native-reanimated';

import { Badge, Card, Chip, CountUp, EmptyState, enterStep, GlassCard, Header, Icon, ListSkeleton, MotionView, Screen, SearchBar, Text, TextButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { pesoExact, shortDateTime } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { mobileRoute } from '@/lib/routes';
import { manilaToday } from '@/lib/time';

type Row = FunctionReturnType<typeof api.myBookings.list>['rows'][number];
type Type = 'all' | 'ride' | 'tour' | 'stay' | 'restaurant' | 'event' | 'guide';
const TYPES: { id: Type; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'ride', label: 'Rides' },
  { id: 'tour', label: 'Tours' },
  { id: 'stay', label: 'Stays' },
  { id: 'restaurant', label: 'Food' },
  { id: 'event', label: 'Events' },
  { id: 'guide', label: 'Guides' },
];
const KIND_ICON: Record<string, { Glyph: LucideIcon; box: string }> = {
  ride: { Glyph: Car, box: 'bg-primary-soft' },
  tour: { Glyph: Route, box: 'bg-primary-soft' },
  stay: { Glyph: Hotel, box: 'bg-accent' },
  restaurant: { Glyph: UtensilsCrossed, box: 'bg-pink' },
  event: { Glyph: PartyPopper, box: 'bg-pink' },
  guide: { Glyph: Map, box: 'bg-success-soft' },
};
type Phase = 'now' | 'upcoming' | 'past';
const PHASES: { id: Phase; label: string }[] = [
  { id: 'now', label: 'Now' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Past' },
];

/** A long history opens fast: this many rows first, then this many more per tap. */
const STEP = 20;

/** The current time, refreshed every 30 s. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** "in 2 d 4 h" / "in 35 min". */
function countdownLabel(at: number | null, now: number) {
  if (at === null) return null;
  const mins = Math.max(0, Math.round((at - now) / 60_000));
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `in ${h} h ${mins % 60} min`;
  return `in ${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Everything the tourist booked or ordered: counts, the next thing coming up, then the list by phase. */
export function MyBookingsScreen() {
  const t = useT();
  const [type, setTypeOnly] = useState<Type>('all');
  const [phase, setPhaseOnly] = useState<Phase>('upcoming');
  const [q, setQOnly] = useState('');
  const [limit, setLimit] = useState(STEP);
  // A new tab, type or search starts again from the first rows.
  const setType = (x: Type) => { setTypeOnly(x); setLimit(STEP); };
  const setPhase = (x: Phase) => { setPhaseOnly(x); setLimit(STEP); };
  const setQ = (x: string) => { setQOnly(x); setLimit(STEP); };
  const data = useQuery(api.myBookings.list, { type, today: manilaToday() });
  const needle = q.trim().toLowerCase();
  const all = data?.rows ?? [];
  const rows = needle ? all.filter((r) => `${r.title} ${r.detail} ${r.status}`.toLowerCase().includes(needle)) : all;
  const active = rows.filter((r) => r.phase === 'active');
  const upcoming = rows.filter((r) => r.phase === 'upcoming');
  const past = rows.filter((r) => r.phase === 'past' || r.phase === 'closed');
  const now = useNow();
  const next = needle ? null : ([...active, ...upcoming.filter((r) => r.at >= now).sort((a, b) => a.at - b.at)][0] ?? null);
  const countdown = countdownLabel(next && next.phase === 'upcoming' ? next.at : null, now);
  const shown = phase === 'now' ? active : phase === 'upcoming' ? upcoming : past;

  return (
    <Screen header={<Header title={t('My bookings')} />}>
      <View className="gap-5 px-6">
        <MotionView entering={enterStep(0)} className="flex-row gap-3">
          <Stat label={t('Now')} value={active.length} tone="text-primary" />
          <Stat label={t('Upcoming')} value={upcoming.length} tone="text-warning" />
          <Stat label={t('Done')} value={past.length} tone="text-success" />
        </MotionView>

        {next ? <UpNext row={next} countdown={countdown} /> : null}

        <SearchBar placeholder={t('Search your bookings')} value={q} onChangeText={setQ} />

        <View className="flex-row rounded-full border border-line bg-white p-1 shadow-soft" accessibilityRole="tablist">
          {PHASES.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: phase === p.id }}
              onPress={() => setPhase(p.id)}
              className={cn('min-h-10 flex-1 items-center justify-center rounded-full', phase === p.id && 'bg-primary')}>
              <Text weight="bold" className={cn('text-sm', phase === p.id ? 'text-white' : 'text-muted')}>
                {t(p.label)}
              </Text>
            </Pressable>
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
          {TYPES.map((x) => (
            <Chip key={x.id} label={t(x.label)} selected={type === x.id} onPress={() => setType(x.id)} />
          ))}
        </ScrollView>

        {data === undefined ? <ListSkeleton /> : null}
        {data && all.length === 0 ? (
          <EmptyState
            Icon={CalendarCheck}
            title={t('Nothing booked yet')}
            body={t('Rides, stays, food and tours you book show up here.')}
            action={{ title: t('Explore Bolinao'), onPress: () => router.navigate('/tourist/explore') }}
          />
        ) : null}
        {data && all.length > 0 && needle && rows.length === 0 ? <EmptyState title={t('Nothing matches')} body={t('Try another word.')} /> : null}
        {data && rows.length > 0 && shown.length === 0 ? <Text className="py-6 text-center text-sm text-muted">{t('Nothing here right now.')}</Text> : null}

        {shown.slice(0, limit).map((r, i) => {
          const to = mobileRoute(r.href);
          const k = KIND_ICON[r.type] ?? KIND_ICON.ride!;
          return (
            <MotionView key={r.key} entering={enterStep(Math.min(i, 6))} layout={LinearTransition.springify().damping(18)}>
              <Card onPress={to ? () => router.push(to) : undefined} className="flex-row items-center gap-3 p-4">
                <View className={cn('h-11 w-11 items-center justify-center rounded-input', k.box)}>
                  <Icon as={k.Glyph} size="lg" className="text-ink" />
                </View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text weight="bold" numberOfLines={1} className="flex-1">
                      {r.title}
                    </Text>
                    <Badge label={r.status} tone={r.tone} />
                  </View>
                  <Text className="text-xs text-muted" numberOfLines={1}>
                    {r.detail}
                  </Text>
                  <View className="flex-row items-center justify-between">
                    {r.amount !== null ? (
                      <Text weight="semibold" className="text-sm">
                        {pesoExact(r.amount)}
                      </Text>
                    ) : (
                      <View />
                    )}
                    {r.action ? (
                      <Text weight="bold" className="text-sm text-primary">
                        {r.action}
                      </Text>
                    ) : to ? (
                      <Icon as={ChevronRight} size="sm" className="text-faint" />
                    ) : null}
                  </View>
                </View>
              </Card>
            </MotionView>
          );
        })}
        {shown.length > limit ? <TextButton title={t('Show more')} onPress={() => setLimit((n) => n + STEP)} /> : null}
      </View>
    </Screen>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <Card className="flex-1 items-center gap-0.5 p-4">
      <CountUp value={value} className={cn('text-3xl', tone)} />
      <Text weight="semibold" className="text-xs text-muted">
        {label}
      </Text>
    </Card>
  );
}

/** The next thing on the tourist's calendar, as a glass ticket with a live countdown. */
function UpNext({ row, countdown }: { row: Row; countdown: string | null }) {
  const t = useT();
  const to = mobileRoute(row.href);
  const k = KIND_ICON[row.type] ?? KIND_ICON.ride!;
  return (
    <Pressable disabled={!to} onPress={to ? () => router.push(to) : undefined} className="data-[active=true]:scale-[0.98]">
      <MotionView entering={enterStep(1)}>
        <GlassCard className="rounded-card-lg">
          <View className="gap-3 bg-primary-soft/60 p-5">
            <View className="flex-row items-center justify-between">
              <Text weight="bold" className="text-xs uppercase tracking-widest text-primary">
                {row.phase === 'active' ? t('Happening now') : t('Up next')}
              </Text>
              {countdown ? (
                <View className="rounded-full bg-primary px-3 py-1">
                  <Text weight="bold" className="text-xs text-white">
                    {countdown}
                  </Text>
                </View>
              ) : null}
            </View>
            <View className="flex-row items-center gap-3">
              <View className={cn('h-12 w-12 items-center justify-center rounded-input', k.box)}>
                <Icon as={k.Glyph} size="xl" className="text-ink" />
              </View>
              <View className="flex-1">
                <Text weight="extrabold" numberOfLines={1} className="text-lg">
                  {row.title}
                </Text>
                <Text className="text-xs text-muted">{shortDateTime(row.at)}</Text>
              </View>
              <Icon as={ChevronRight} size="md" className="text-primary" />
            </View>
          </View>
        </GlassCard>
      </MotionView>
    </Pressable>
  );
}
