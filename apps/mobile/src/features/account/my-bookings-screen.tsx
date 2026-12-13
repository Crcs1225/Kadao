import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Chip, EmptyState, Loading, Screen, SearchBar, TabHeader, Text, TextButton } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { manilaToday } from '@/lib/time';

import { BookingRow } from './booking-row';

type Type = 'all' | 'ride' | 'tour' | 'stay' | 'restaurant' | 'event' | 'guide';
const TYPES: { id: Type; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'ride', label: 'Rides' }, { id: 'stay', label: 'Stays' }, { id: 'restaurant', label: 'Food' },
  { id: 'tour', label: 'Tours' }, { id: 'guide', label: 'Guides' }, { id: 'event', label: 'Events' },
];
const PHASE = { active: 'Happening now', upcoming: 'Coming up', past: 'Done', closed: 'Cancelled or closed' } as const;

/** A long history opens fast: a few of each group first, then this many more per tap. */
const FEW = 5;
const STEP = 20;

/** Everything the tourist booked or ordered, in one list: what is happening now first. */
export function MyBookingsScreen() {
  const t = useT();
  const [type, setType] = useState<Type>('all');
  const [q, setQ] = useState('');
  const [more, setMore] = useState<Partial<Record<keyof typeof PHASE, number>>>({});
  const data = useQuery(api.myBookings.list, { type, today: manilaToday() });
  const needle = q.trim().toLowerCase();
  const limit = (phase: keyof typeof PHASE) => (needle || phase === 'active' ? STEP : FEW) + (more[phase] ?? 0);
  const rows = (data?.rows ?? []).filter((r) => !needle || `${r.title} ${r.detail} ${r.status}`.toLowerCase().includes(needle));
  const groups = (['active', 'upcoming', 'past', 'closed'] as const).map((phase) => ({ phase, rows: rows.filter((r) => r.phase === phase) }));

  return (
    <Screen header={<TabHeader title={t('My bookings')} />}>
      <Box className="px-6"><SearchBar placeholder={t('Search your bookings')} value={q} onChangeText={setQ} /></Box>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-6 py-4">
        {TYPES.map((x) => <Chip key={x.id} label={t(x.label)} selected={type === x.id} onPress={() => setType(x.id)} />)}
      </ScrollView>
      <Box className="gap-6 px-6">
        {data === undefined ? <Loading /> : null}
        {data && rows.length === 0 ? (needle
          ? <EmptyState title={t('Nothing matches')} body={t('Try another word.')} />
          : <EmptyState title={t('Nothing booked yet')} body={t('Rides, stays, food and tours you book show up here.')} action={t('Explore Bolinao')} onAction={() => router.navigate('/tourist/explore')} />) : null}
        {groups.filter((g) => g.rows.length).map((g) => (
          <Box key={g.phase} className="gap-3">
            <Text weight="bold" accessibilityRole="header" className="text-lg">{t(PHASE[g.phase])}</Text>
            {g.rows.slice(0, limit(g.phase)).map((r) => <BookingRow key={r.key} row={r} />)}
            {g.rows.length > limit(g.phase) ? <TextButton title={t('Show more')} onPress={() => setMore((m) => ({ ...m, [g.phase]: (m[g.phase] ?? 0) + STEP }))} /> : null}
          </Box>
        ))}
      </Box>
    </Screen>
  );
}
