import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { usePaginatedQuery } from 'convex/react';
import { router } from 'expo-router';
import { BadgeCheck, Star } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, EmptyState, Header, Loading, Screen, SearchBar, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';

/** LGU-certified local guides (P2-02). Request a day; the guide is paid in cash on the day. */
export function GuidesScreen() {
  const { tenantSlug } = useTenant();
  const { results, status, loadMore } = usePaginatedQuery(api.guides.directory, { tenantSlug }, { initialNumItems: 12 });
  const t = useT();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = results.filter((g) => `${g.name} ${g.bio} ${g.specialties.join(' ')}`.toLowerCase().includes(needle));
  useEffect(() => { if (needle && status === 'CanLoadMore') loadMore(12); }, [needle, status, loadMore]);
  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(12) : undefined} header={<Header title="Local guides" />}>
      <View className="gap-4 px-6">
        <SearchBar placeholder={t('Search guides')} value={q} onChangeText={setQ} />
        <Text className="text-sm text-muted">LGU-certified guides, some with a photographer add-on. Nothing is paid in the app: you pay your guide in cash on the day.</Text>
        <Button title="Your guide tours" variant="outline" onPress={() => router.push('/tourist/guides/mine')} />
        {status === 'LoadingFirstPage' ? <Loading /> : null}
        {status !== 'LoadingFirstPage' && results.length === 0 ? <EmptyState title="No guides available right now" body="Check back later." /> : null}
        {needle && status === 'Exhausted' && results.length > 0 && shown.length === 0 ? <EmptyState title={t('Nothing matches')} body={t('Try another word.')} /> : null}
        {shown.map((g) => (
          <Card key={g._id} onPress={() => router.push({ pathname: '/tourist/guides/[guideId]', params: { guideId: g._id } })} className="gap-2">
            <View className="flex-row items-center justify-between gap-2">
              <Text weight="bold" className="flex-1 text-base">{g.name}</Text>
              <Badge label="Certified" tone="success" icon={<BadgeCheck size={12} color={colors.success} />} />
            </View>
            {g.ratingCount > 0 ? (
              <View className="flex-row items-center gap-1">
                <Star size={14} color={colors.star} fill={colors.star} />
                <Text className="text-xs text-muted">{g.rating.toFixed(1)} ({g.ratingCount}) · {g.toursServed} tours</Text>
              </View>
            ) : null}
            <Text className="text-sm text-muted" numberOfLines={2}>{g.bio}</Text>
            {g.specialties.length ? <Text className="text-xs text-primary">{g.specialties.join(' · ')}</Text> : null}
            <Text weight="bold" className="text-sm">{pesoExact(g.rates.hourly)} / hour{g.rates.fullDayPackage !== null ? ` · full day ${pesoExact(g.rates.fullDayPackage)}` : ''}</Text>
          </Card>
        ))}
        {status === 'CanLoadMore' ? <Button title="Show more guides" variant="outline" onPress={() => loadMore(12)} /> : null}
      </View>
    </Screen>
  );
}
