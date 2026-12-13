import { api } from '@kadao/backend/api';
import { rankResorts } from '@kadao/core';
import { colors } from '@kadao/ui';
import { usePaginatedQuery } from 'convex/react';
import { router } from 'expo-router';
import { Hotel, ShieldCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, Card, EmptyState, Header, Label, Loading, PlaceRow, Screen, SearchBar, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';

import { TIER_BADGE } from './tier-badge';

const STAY_STATUS: Record<string, string> = { requested: 'Waiting for the resort', confirmed: 'Confirmed', declined: 'Declined', inquiry: 'Inquiry sent' };

/** Draft 03 — Resort Browse (D-08). Ranked by permit tier, then rating. Only verified resorts take online requests. */
export function ResortsScreen() {
  const t = useT();
  const [q, setQ] = useState('');
  const { tenantSlug, onDate } = useTenant();
  const resorts = usePaginatedQuery(api.catalog.resortDirectory, { tenantSlug, onDate }, { initialNumItems: 20 });
  const { results: mine, status, loadMore } = usePaginatedQuery(api.resorts.myStayPage, {}, { initialNumItems: 15 });

  const needle = q.trim().toLowerCase();
  const shown = rankResorts(resorts.results).filter((r) => `${r.name} ${r.description}`.toLowerCase().includes(needle));
  // Searching looks through every resort, not only the first page.
  const { status: listStatus, loadMore: loadResorts } = resorts;
  useEffect(() => { if (needle && listStatus === 'CanLoadMore') loadResorts(20); }, [needle, listStatus, loadResorts]);

  return (
    <Screen onEndReached={status === 'CanLoadMore' ? () => loadMore(15) : undefined} header={<Header title="Resorts" right={<Button title="My stays" variant="ghost" onPress={() => router.push('/tourist/resorts/stays')} />} />}>
      <Box className="gap-4 px-6">
        <SearchBar placeholder={t('Search stays')} value={q} onChangeText={setQ} />
        <Text className="text-sm text-muted">Verified resorts have a valid business permit on file with the LGU. Others take inquiries only.</Text>
        {resorts.status === 'LoadingFirstPage' ? <Loading /> : null}
        {shown.map((r) => (
          <PlaceRow
            key={r._id}
            photo={stayCover(r.cover, r.demoMedia)}
            Icon={Hotel}
            tone="pink"
            title={r.name}
            subtitle={r.description}
            rating={r.rating}
            badge={<><Badge label={t(TIER_BADGE[r.tier].label)} tone={TIER_BADGE[r.tier].tone} icon={r.tier === 'verified' ? <ShieldCheck size={10} color={colors.success} /> : undefined} />{!r.canBookOnline ? <Text className="text-xs text-muted">{t('Inquiry only')}</Text> : null}</>}
            onPress={() => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: r._id } })}
          />
        ))}
        {resorts.status === 'Exhausted' && shown.length === 0 ? <EmptyState title={t('Nothing matches')} body={t('Try another word.')} /> : null}

        {resorts.status === 'CanLoadMore' || resorts.status === 'LoadingMore' ? (
          <Button title="Show more resorts" loading={resorts.status === 'LoadingMore'} onPress={() => resorts.loadMore(20)} />
        ) : null}

        {mine.length > 0 ? (
          <Box className="mt-4 gap-3">
            <Label>Your requests</Label>
            {mine.map((s) => (
              <Card key={s._id} className="gap-1">
                <Box className="flex-row items-center justify-between">
                  <Text weight="bold">{s.resortName}</Text>
                  <Badge label={s.completedAt !== null ? 'Completed' : STAY_STATUS[s.status] ?? s.status} tone={s.status === 'confirmed' ? 'success' : s.status === 'declined' ? 'danger' : 'primary'} />
                </Box>
                <Text className="text-xs text-muted">{s.roomName ? `${s.roomName} · ${s.checkIn} → ${s.checkOut}` : s.message}</Text>
                {s.reply ? <Text className="text-sm text-ink">Reply: “{s.reply}”</Text> : null}
                {s.pickupBookingId ? <Text className="text-xs text-primary">The resort booked a pick-up for you. See Bookings.</Text> : null}
              </Card>
            ))}
            {status === 'CanLoadMore' || status === 'LoadingMore' ? (
              <Button title="Show older stays" loading={status === 'LoadingMore'} onPress={() => loadMore(15)} />
            ) : null}
          </Box>
        ) : null}
      </Box>
    </Screen>
  );
}
