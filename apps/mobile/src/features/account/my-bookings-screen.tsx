import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Badge, Card, Chip, EmptyState, Header, Label, Screen, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { mobileRoute } from '@/lib/routes';
import { manilaToday } from '@/lib/time';

type Type = 'all' | 'ride' | 'tour' | 'stay' | 'restaurant' | 'event' | 'guide';
const TYPES: { id: Type; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'ride', label: 'Rides' }, { id: 'tour', label: 'Tours' }, { id: 'stay', label: 'Stays' },
  { id: 'restaurant', label: 'Food' }, { id: 'event', label: 'Events' }, { id: 'guide', label: 'Guides' },
];
const PHASE = { active: 'Happening now', upcoming: 'Coming up', past: 'Done', closed: 'Cancelled or closed' } as const;

/** Everything the tourist booked or ordered, in one list: what is happening now first. */
export function MyBookingsScreen() {
  const [type, setType] = useState<Type>('all');
  const data = useQuery(api.myBookings.list, { type, today: manilaToday() });
  const groups = (['active', 'upcoming', 'past', 'closed'] as const).map((phase) => ({ phase, rows: (data?.rows ?? []).filter((r) => r.phase === phase) }));

  return (
    <Screen header={<Header title="My bookings" />}>
      <View className="gap-4 px-6">
        <View className="flex-row flex-wrap gap-2">{TYPES.map((t) => <Chip key={t.id} label={t.label} selected={type === t.id} onPress={() => setType(t.id)} />)}</View>
        {data === undefined ? <ActivityIndicator className="mt-10" color={colors.primary} /> : null}
        {data && data.rows.length === 0 ? <EmptyState title="Nothing booked yet" body="Rides, stays, food and tours you book show up here." /> : null}
        {groups.filter((g) => g.rows.length).map((g) => (
          <View key={g.phase} className="gap-3">
            <Label>{PHASE[g.phase]}</Label>
            {g.rows.map((r) => {
              const to = mobileRoute(r.href);
              return (
                <Card key={r.key} onPress={to ? () => router.push(to) : undefined} className="gap-1">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text weight="bold" className="flex-1">{r.title}</Text>
                    <Badge label={r.status} tone={r.tone} />
                  </View>
                  <Text className="text-xs text-muted">{r.detail}</Text>
                  <View className="flex-row items-center justify-between">
                    {r.amount !== null ? <Text weight="semibold" className="text-sm">{pesoExact(r.amount)}</Text> : <View />}
                    {r.action ? <Text weight="bold" className="text-sm text-primary">{r.action}</Text> : to ? <ChevronRight size={16} color={colors.faint} /> : null}
                  </View>
                </Card>
              );
            })}
          </View>
        ))}
      </View>
    </Screen>
  );
}
