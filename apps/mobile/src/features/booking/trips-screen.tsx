import { api } from '@kadao/backend/api';
import { isFreshPoint } from '@kadao/core';
import { useQuery } from 'convex/react';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { CalendarCheck, CircleAlert, MessageCircle } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';

import { Badge, Button, Card, Chip, EmptyState, IconTile, ListSkeleton, PageTitle, Screen, Text, TextButton } from '@/components/ui';
import { Box, Icon, Pressable } from '@/components/ui/gluestack';
import { BOOKING_KIND, BookingRow, type Booking } from '@/features/account/booking-row';
import { openChat } from '@/features/chat/chat-button';
import type { ChatThread } from '@/features/chat/chat-screen';
import { SafetyButton } from '@/features/safety/safety-button';
import { cn } from '@/lib/cn';
import { shortDateTime } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { mobileRoute } from '@/lib/routes';
import { manilaToday } from '@/lib/time';

import { byDay, byMonth, timeLabel } from './trip-groups';

const VIEWS = [{ id: 'upcoming', label: 'Upcoming' }, { id: 'past', label: 'Past' }] as const;
type View = (typeof VIEWS)[number]['id'];
const TYPES: { id: Booking['type']; label: string }[] = [
  { id: 'ride', label: 'Rides' }, { id: 'tour', label: 'Tours' }, { id: 'stay', label: 'Stays' },
  { id: 'restaurant', label: 'Food' }, { id: 'event', label: 'Events' }, { id: 'guide', label: 'Guides' },
];
/** A long history opens fast: this many rows first, then this many more per tap. */
const STEP = 20;

const isRide = (row: Booking) => row.type === 'ride' || row.type === 'tour';
const open = (row: Booking) => {
  const to = mobileRoute(row.href);
  if (to) router.push(to);
};

/** Every booking in one place (2026-12-15): the plan ahead, day by day, and everything that is over. */
export function TripsScreen() {
  const t = useT();
  const [view, setView] = useState<View>('upcoming');
  // The day changes while the app stays open: read the clock again whenever the tab is shown.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []));
  const today = manilaToday(now);
  const data = useQuery(api.myBookings.list, { type: 'all', today });

  return (
    <Screen header={
      <Box className="pb-3">
        <PageTitle title={t('Your trips')} right={<SafetyButton />} />
        <Box accessibilityRole="tablist" className="mx-6 mt-3 flex-row rounded-full border border-line bg-white p-1 shadow-soft">
          {VIEWS.map(({ id, label }) => (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: view === id }} onPress={() => setView(id)}
              className={cn('min-h-11 flex-1 items-center justify-center rounded-full', view === id ? 'bg-primary' : 'bg-white')}>
              <Text weight="bold" className={cn('text-sm', view === id ? 'text-white' : 'text-muted')}>{t(label)}</Text>
            </Pressable>
          ))}
        </Box>
      </Box>
    }>
      {!data ? <Box className="px-6"><ListSkeleton /></Box>
        : view === 'upcoming' ? <Upcoming rows={data.rows} today={today} now={now} /> : <Past rows={data.rows} />}
    </Screen>
  );
}

function Upcoming({ rows, today, now }: { rows: Booking[]; today: string; now: number }) {
  const t = useT();
  const active = rows.filter((r) => r.phase === 'active').sort((a, b) => Number(isRide(b)) - Number(isRide(a)));
  const toDo = rows.filter((r) => r.action).sort((a, b) => a.at - b.at);
  const days = byDay(rows.filter((r) => r.phase === 'upcoming'), today);

  if (!active.length && !toDo.length && !days.length) {
    return (
      <Box>
        <EmptyState Icon={CalendarCheck} title={t('Nothing coming up')} body={t('Rides, stays, food and tours you book show up here.')}
          action={{ title: t('Book a ride'), onPress: () => router.push('/tourist/book-ride') }} />
        <TextButton title={t('Explore Bolinao')} onPress={() => router.navigate('/tourist/explore')} />
      </Box>
    );
  }
  return (
    <Box className="gap-5 px-6 pt-1">
      {active.length ? <HappeningNow rows={active} today={today} now={now} /> : null}
      {toDo.length ? <NeedsAction rows={toDo} /> : null}
      {days.map((day) => (
        <Box key={day.key} className="gap-2">
          <Text weight="extrabold" accessibilityRole="header">{t(day.label)}</Text>
          {day.rows.map((row) => (
            <Box key={row.key} className="flex-row gap-2">
              <Box className="w-16 border-r-2 border-accent pr-2 pt-4">
                <Text weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className="text-right text-[11px] leading-4 text-muted">{timeLabel(row.at)}</Text>
              </Box>
              <Box className="min-w-0 flex-1"><BookingRow row={row} compact /></Box>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}

/** Rides first, with the driver and the minutes away; anything else under way opens its booking. */
function HappeningNow({ rows, today, now }: { rows: Booking[]; today: string; now: number }) {
  const t = useT();
  const focused = useIsFocused();
  const moving = rows.some((r) => isRide(r) || r.type === 'restaurant');
  const live = useQuery(api.live.mine, focused && moving ? { today } : 'skip');
  return (
    <Box className="gap-3">
      {rows.map((row) => {
        const id = row.key.slice(2);
        const ride = live?.rides.find((r) => r.bookingId === id);
        const delivery = live?.deliveries.find((d) => d.orderId === id);
        const point = ride?.driver ?? delivery?.rider ?? null;
        const minutes = isFreshPoint(point, now) ? ride?.etaMinutes ?? delivery?.etaMinutes ?? null : null;
        const who = ride ? [ride.driverName, ride.vehicle, ride.plate] : delivery ? [delivery.riderName, delivery.vehicle, delivery.plate] : [];
        const thread: ChatThread | null = isRide(row) ? { kind: 'ride', id: id as never } : delivery ? { kind: 'order', id: id as never } : null;
        const kind = BOOKING_KIND[row.type];
        return (
          <Card key={row.key} className="gap-3 p-4">
            <Box className="flex-row items-center justify-between gap-2">
              <Badge label={t(row.status)} tone={row.tone} />
              {minutes !== null ? <Text weight="bold">{t('{n} min away', { n: minutes })}</Text> : null}
            </Box>
            <Pressable accessibilityRole="button" onPress={() => open(row)} className="flex-row items-center gap-3 data-[active=true]:opacity-70">
              <IconTile Icon={kind.Icon} tone={kind.tone} />
              <Box className="min-w-0 flex-1">
                <Text weight="extrabold" numberOfLines={2} className="text-lg leading-6">{row.title}</Text>
                <Text className="text-xs text-muted" numberOfLines={2}>{who.filter(Boolean).join(' · ') || row.detail}</Text>
              </Box>
            </Pressable>
            {thread ? (
              <Box className="flex-row gap-2">
                <Button title={t('Live map')} className="min-h-12 flex-1 px-3" onPress={() => router.push({ pathname: '/tourist/live', params: { activity: id } })} />
                <Button title={t('Message')} variant="outline" className="min-h-12 flex-1 px-3" icon={<Icon as={MessageCircle} size="md" className="shrink-0 text-primary" />}
                  onPress={() => openChat(thread)} />
              </Box>
            ) : <Button title={t('View booking')} variant="outline" className="min-h-12" onPress={() => open(row)} />}
          </Card>
        );
      })}
    </Box>
  );
}

/** Unpaid bookings: the earliest one, the rest on a tap. They also stay under their own day. */
function NeedsAction({ rows }: { rows: Booking[] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const more = rows.length - 1;
  return (
    <Box className="gap-3 rounded-card border border-warning/30 bg-warning-soft p-4">
      <Box className="flex-row items-center gap-2">
        <Icon as={CircleAlert} size="md" className="text-warning" />
        <Text weight="extrabold" accessibilityRole="header">{t('Needs your action')}</Text>
      </Box>
      {(all ? rows : rows.slice(0, 1)).map((row) => (
        <Box key={row.key} className="gap-2">
          <Box>
            <Text weight="bold" numberOfLines={2}>{row.title}</Text>
            <Text className="text-xs text-muted">{shortDateTime(row.at)}</Text>
          </Box>
          <Button title={t(row.action ?? 'View booking')} className="min-h-12" onPress={() => open(row)} />
        </Box>
      ))}
      {more > 0 && !all ? <TextButton title={t('{n} more to pay', { n: more })} onPress={() => setAll(true)} /> : null}
    </Box>
  );
}

function Past({ rows }: { rows: Booking[] }) {
  const t = useT();
  const [type, setType] = useState<Booking['type'] | 'all'>('all');
  const [limit, setLimit] = useState(STEP);
  const past = rows.filter((r) => r.phase === 'past' || r.phase === 'closed').sort((a, b) => b.at - a.at);
  const shown = type === 'all' ? past : past.filter((r) => r.type === type);
  const types = TYPES.filter((x) => past.some((r) => r.type === x.id));
  const choose = (next: typeof type) => { setType(next); setLimit(STEP); };

  if (!past.length) return <EmptyState Icon={CalendarCheck} title={t('No past bookings yet')} body={t('Trips you finish show up here, ready to book again.')} />;
  return (
    <Box>
      {types.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-6 pb-4 pt-1">
          <Chip label={t('All')} selected={type === 'all'} onPress={() => choose('all')} />
          {types.map((x) => <Chip key={x.id} label={t(x.label)} selected={type === x.id} onPress={() => choose(x.id)} />)}
        </ScrollView>
      ) : null}
      <Box className="gap-5 px-6">
        {byMonth(shown.slice(0, limit)).map((month) => (
          <Box key={month.key} className="gap-3">
            <Text weight="extrabold" accessibilityRole="header">{month.label}</Text>
            {month.rows.map((row) => {
              const again = row.again ? mobileRoute(row.again) : null;
              return (
                <BookingRow key={row.key} row={row} when={shortDateTime(row.at)} faded={row.phase === 'closed'}
                  button={row.canRate ? { title: t('Rate'), onPress: () => open(row) } : again ? { title: t('Book again'), onPress: () => router.push(again) } : undefined} />
              );
            })}
          </Box>
        ))}
        {shown.length > limit ? <TextButton title={t('Show more')} onPress={() => setLimit((n) => n + STEP)} /> : null}
      </Box>
    </Box>
  );
}
