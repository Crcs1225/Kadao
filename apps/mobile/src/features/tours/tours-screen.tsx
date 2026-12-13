import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { ChevronRight, Clock, MapPin, Route, UserCheck } from 'lucide-react-native';
import { useState } from 'react';

import { api } from '@kadao/backend/api';
import { TRIP_LABEL } from '@kadao/core';

import { Badge, Button, Chip, EmptyState, Header, ListSkeleton, Screen, SearchBar, Text } from '@/components/ui';
import { Box, Card, Divider, HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'half_day', label: 'Half day' },
  { id: 'whole_day', label: 'Whole day' },
] as const;

/** Suggested routes are booked as private rides, with the stops passed to the driver. */
export function ToursScreen() {
  const t = useT();
  const { tenantSlug } = useTenant();
  const routes = useQuery(api.catalog.tours, { tenantSlug });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const needle = query.trim().toLowerCase();
  const filtered = Boolean(needle) || filter !== 'all';
  const shown = routes?.filter((route) =>
    (filter === 'all' || route.trip === filter) &&
    (!needle || [route.name, ...route.stopNames].some((text) => text.toLowerCase().includes(needle))));

  return (
    <Screen header={<Header title={t('Tours')} />}>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-5">
        <Pressable accessibilityRole="button" accessibilityLabel={t('Local guides')}
          onPress={() => router.push('/tourist/guides')} className="rounded-card data-[active=true]:opacity-80">
          <Card size="sm" className="flex-row items-center gap-3">
            <Box className="h-11 w-11 items-center justify-center rounded-input bg-primary-soft">
              <Icon as={UserCheck} size="md" className="text-primary" />
            </Box>
            <VStack className="min-w-0 flex-1 gap-0.5">
              <Text weight="bold">{t('Local guides')}</Text>
              <Text className="text-sm text-muted">{t('Explore with an LGU-certified guide.')}</Text>
            </VStack>
            <Icon as={ChevronRight} size="md" className="text-primary" />
          </Card>
        </Pressable>

        <VStack className="gap-3">
          <SearchBar placeholder={t('Search tours or stops')} value={query} onChangeText={setQuery} />
          <HStack className="flex-wrap gap-2">
            {FILTERS.map((item) => <Chip key={item.id} label={t(item.label)} selected={filter === item.id} onPress={() => setFilter(item.id)} />)}
          </HStack>
        </VStack>

        {shown === undefined ? <ListSkeleton /> : null}
        {shown?.length === 0 ? (
          <EmptyState Icon={Route} title={t(filtered ? 'Nothing matches' : 'No suggested routes right now.')}
            body={filtered ? t('Try another search or filter.') : undefined}
            action={filtered ? { title: t('Clear filters'), onPress: () => { setQuery(''); setFilter('all'); } } : undefined} />
        ) : null}
        {shown?.map((route) => (
          <Card key={route._id} size="sm">
            <Pressable accessibilityRole="button" accessibilityLabel={route.name} accessibilityHint={t('Open tour details')}
              onPress={() => router.push({ pathname: '/tourist/tours/[tourId]', params: { tourId: route._id } })}
              className="gap-3 rounded-input data-[active=true]:opacity-80">
              <HStack className="items-center gap-3">
                <Box className="h-11 w-11 items-center justify-center rounded-input bg-primary-soft">
                  <Icon as={Route} size="md" className="text-primary" />
                </Box>
                <Text weight="extrabold" className="min-w-0 flex-1 text-lg">{route.name}</Text>
                <Icon as={ChevronRight} size="md" className="text-primary" />
              </HStack>
              <HStack className="flex-wrap items-center gap-2">
                <Badge label={t(TRIP_LABEL[route.trip])} />
                {route.tag ? <Badge label={route.tag} tone="neutral" /> : null}
                <HStack className="items-center gap-1">
                  <Icon as={Clock} size="sm" className="text-muted" />
                  <Text className="text-sm text-muted">{t('About {hours} h', { hours: route.durationHours })}</Text>
                </HStack>
              </HStack>
              {route.stopNames.length ? (
                <HStack className="items-start gap-2">
                  <Icon as={MapPin} size="sm" className="mt-0.5 text-muted" />
                  <Text className="min-w-0 flex-1 text-sm text-muted">{route.stopNames.join(' → ')}</Text>
                </HStack>
              ) : null}
            </Pressable>
            <Divider />
            <Button title={t('Book private ride')}
              onPress={() => router.push({ pathname: '/tourist/book-ride', params: { trip: route.trip, route: route._id } })} />
          </Card>
        ))}
      </VStack>
    </Screen>
  );
}
