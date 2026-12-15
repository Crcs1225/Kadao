import { api } from '@kadao/backend/api';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { Hotel, MapPin, Route, UserCheck, UtensilsCrossed } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, type TextInput } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Chip, EmptyState, Loading, PlaceRow, Screen, SearchBar, Header, Text, TextButton } from '@/components/ui';
import { CartButton } from '@/features/restaurants/cart-button';
import { TIER_BADGE } from '@/features/resorts/tier-badge';
import { SafetyButton } from '@/features/safety/safety-button';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUri, spotPhoto, stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';

type Kind = 'all' | 'spots' | 'stays' | 'food' | 'tours' | 'guides';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'spots', label: 'Places' }, { id: 'stays', label: 'Stays' }, { id: 'food', label: 'Food' }, { id: 'tours', label: 'Tours' }, { id: 'guides', label: 'Guides' },
];
/** With "All", each kind shows a few; its chip shows the rest. */
const FEW = 3;

/** Everything in town in one search: places, stays, food, tours and guides. */
export function ExploreScreen() {
  const t = useT();
  const { tenantSlug, onDate } = useTenant();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  // Opened from Home's search box: ready to type.
  useEffect(() => {
    if (!focus) return;
    const id = setTimeout(() => input.current?.focus(), 250);
    return () => clearTimeout(id);
  }, [focus]);
  useEffect(() => {
    const id = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);

  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const services = launch?.services as Record<string, boolean> | undefined;
  const on = (service: string) => services != null && services[service] !== false;
  const rides = on('rides') && launch?.settingsReady === true && (launch.faresReady || launch.demoPaymentsAvailable);
  const spots = useQuery(api.catalog.spots, { tenantSlug });
  const stays = useQuery(api.catalog.resorts, on('stays') ? { tenantSlug, onDate } : 'skip');
  const food = usePaginatedQuery(api.restaurants.list, on('restaurants') ? { tenantSlug, q: search, method: 'any' } : 'skip', { initialNumItems: 12 });
  const tours = useQuery(api.catalog.tours, on('tours') && rides ? { tenantSlug, onDate } : 'skip');
  const guides = useQuery(api.guides.list, on('guides') ? { tenantSlug, onDate } : 'skip');

  const has = (...texts: (string | null | undefined)[]) => texts.join(' ').toLowerCase().includes(search.toLowerCase());
  const found: Record<Exclude<Kind, 'all'>, ReactNode[]> = {
    spots: (spots ?? []).filter((s) => has(s.name, s.tagline)).map((s) => (
      <PlaceRow key={s._id} photo={spotPhoto(s.photoKey)} Icon={MapPin} tone="primary" title={s.name} subtitle={s.tagline} rating={s.rating}
        onPress={() => router.push({ pathname: '/tourist/spots/[slug]', params: { slug: s.slug } })} />
    )),
    stays: (stays ?? []).filter((r) => has(r.name, r.description)).map((r) => (
      <PlaceRow key={r._id} photo={stayCover(r.cover, r.demoMedia)} Icon={Hotel} tone="pink" title={r.name} subtitle={r.description} rating={r.rating} badge={<Badge label={t(TIER_BADGE[r.tier].label)} tone={TIER_BADGE[r.tier].tone} />}
        onPress={() => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: r._id } })} />
    )),
    food: food.results.map((r) => (
      <PlaceRow key={r._id} photo={imageUri(r.photoUrl)} Icon={UtensilsCrossed} tone="warning" title={r.name} subtitle={`${r.cuisine} · ${r.openingHours}`}
        onPress={() => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } })} />
    )),
    tours: (tours ?? []).filter((x) => has(x.name, x.stopNames.join(' '))).map((x) => (
      <PlaceRow key={x._id} photo={null} Icon={Route} tone="success" title={x.name} subtitle={x.stopNames.join(' → ')} badge={<Text weight="bold" className="text-sm text-primary">{pesoExact(x.price)}</Text>}
        onPress={() => router.push({ pathname: '/tourist/tours/[tourId]', params: { tourId: x._id } })} />
    )),
    guides: (guides ?? []).filter((g) => has(g.name, g.bio, g.specialties.join(' '))).map((g) => (
      <PlaceRow key={g._id} photo={null} Icon={UserCheck} tone="accent" title={g.name} subtitle={g.bio} rating={g.ratingCount ? g.rating : undefined} badge={<Text weight="bold" className="text-sm text-primary">{t('{amount} / hour', { amount: pesoExact(g.rates.hourly) })}</Text>}
        onPress={() => router.push({ pathname: '/tourist/guides/[guideId]', params: { guideId: g._id } })} />
    )),
  };
  const loading = spots === undefined || launch === undefined || (on('stays') && stays === undefined) || food.status === 'LoadingFirstPage';
  const shown = KINDS.filter((k): k is { id: Exclude<Kind, 'all'>; label: string } => k.id !== 'all' && (kind === 'all' || kind === k.id) && found[k.id].length > 0);

  return (
    <Screen header={<Header back={false} title={t('Explore')} right={<Box className="flex-row gap-2"><CartButton hideWhenEmpty /><SafetyButton /></Box>} />} onEndReached={kind === 'food' && food.status === 'CanLoadMore' ? () => food.loadMore(12) : undefined}>
      <Box className="px-6"><SearchBar ref={input} placeholder={t('Search beaches, stays, food…')} value={q} onChangeText={setQ} /></Box>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-2 px-6 py-4">
        {KINDS.map((k) => <Chip key={k.id} label={t(k.label)} selected={kind === k.id} onPress={() => setKind(k.id)} />)}
      </ScrollView>
      <Box className="gap-6 px-6">
        {shown.map((k) => (
          <Box key={k.id} className="gap-3">
            <Box className="flex-row items-center justify-between">
              <Text weight="bold" accessibilityRole="header" className="text-lg">{t(k.label)}</Text>
              {kind === 'all' && found[k.id].length > FEW ? <TextButton title={t('See all')} onPress={() => setKind(k.id)} /> : null}
            </Box>
            {kind === 'all' ? found[k.id].slice(0, FEW) : found[k.id]}
          </Box>
        ))}
        {shown.length === 0 ? (loading ? <Loading /> : <EmptyState title={search ? t('Nothing matches') : t('Nothing here yet')} body={search ? t('Try another word.') : t('Check back when this opens in Bolinao.')} />) : null}
      </Box>
    </Screen>
  );
}
