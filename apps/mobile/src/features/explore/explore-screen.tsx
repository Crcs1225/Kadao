import { api } from '@kadao/backend/api';
import { TRIP_LABEL } from '@kadao/core';
import { colors } from '@kadao/ui';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { Hotel, LayoutGrid, Map as MapIcon, MapPin, Route, UserCheck, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, type TextInput } from 'react-native';

import { Avatar, Badge, Chip, EmptyState, Loading, PageTitle, PhotoCard, PlaceRow, RatingPill, Screen, SearchBar, SectionHeader, Text, type Tone } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { CartButton } from '@/features/restaurants/cart-button';
import { StayPlaceholder } from '@/features/resorts/stay-placeholder';
import { TIER_BADGE } from '@/features/resorts/tier-badge';
import { TownDistance } from '@/features/resorts/town-distance';
import { SafetyButton } from '@/features/safety/safety-button';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUri, spotCover, spotPhoto, stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';

import { ExploreMap, type MapItem } from './explore-map';
import { RecentSearches, rememberSearch } from './recent-searches';

type Kind = 'spots' | 'stays' | 'food' | 'tours' | 'guides';
/** The order never changes (decided 2026-12-15): where to go, where to sleep, what to eat, then extras. */
const KINDS: { id: Kind; label: string; Icon: LucideIcon; tone: Tone }[] = [
  { id: 'spots', label: 'Places', Icon: MapPin, tone: 'primary' },
  { id: 'stays', label: 'Stays', Icon: Hotel, tone: 'pink' },
  { id: 'food', label: 'Food', Icon: UtensilsCrossed, tone: 'warning' },
  { id: 'tours', label: 'Tours', Icon: Route, tone: 'success' },
  { id: 'guides', label: 'Guides', Icon: UserCheck, tone: 'accent' },
];
/** A photo row, and each kind in a search, shows this many; "See all" shows the rest. */
const IN_ROW = 8;
const IN_SEARCH = 3;
/** The server filters restaurants after paging, so a search reads at most this many more pages. */
const MORE_FOOD_PAGES = 2;
/** The map shows every result, not a first page: up to about 200 restaurants. */
const MAP_FOOD_PAGES = 8;
/** What has a place on the map; tours and guides do not. */
const ON_MAP = { spots: 'place', stays: 'stay', food: 'food' } as const;
const onMap = (kind: Kind | 'all'): kind is keyof typeof ON_MAP => kind in ON_MAP;

export type Item = { key: string; Icon: LucideIcon; photo: string | null; placeholder?: ReactNode; title: string; subtitle: string; rating?: number; badge?: ReactNode; price?: string; pin?: { lat: number; lng: number; rideTo: string }; open: () => void };

/** The town in photos, one row per kind, and the app's only search: places, stays, food, tours and guides. */
export function ExploreScreen() {
  const t = useT();
  const { tenantSlug, onDate } = useTenant();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [map, setMap] = useState(false);
  // Opened from Home's search box (a new value each time): everything, ready to type.
  const [focused, setFocused] = useState(focus);
  if (focus !== focused) { setFocused(focus); setKind('all'); setMap(false); }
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
  // A ride can always be asked for (saved for a reminder while none can be booked); day tours need prices.
  const canRide = on('rides');
  const spots = useQuery(api.catalog.spots, { tenantSlug });
  const stays = useQuery(api.catalog.resorts, on('stays') ? { tenantSlug, onDate } : 'skip');
  const food = usePaginatedQuery(api.restaurants.list, on('restaurants') ? { tenantSlug, q: search, method: 'any' } : 'skip', { initialNumItems: 12 });
  const tours = useQuery(api.catalog.tours, on('tours') && rides ? { tenantSlug, onDate } : 'skip');
  const guides = useQuery(api.guides.list, on('guides') ? { tenantSlug, onDate } : 'skip');

  const pages = useRef({ search: '', read: 0 });
  useEffect(() => {
    if (pages.current.search !== search) pages.current = { search, read: 0 };
    if ((search || map) && food.status === 'CanLoadMore' && pages.current.read < (map ? MAP_FOOD_PAGES : MORE_FOOD_PAGES)) {
      pages.current.read += 1;
      food.loadMore(24);
    }
  }, [food, search, map]);

  const has = (...texts: (string | null | undefined)[]) => texts.join(' ').toLowerCase().includes(search.toLowerCase());
  const photoKeyOf = new Map((spots ?? []).map((s) => [s.slug, s.photoKey]));
  const found: Record<Kind, Item[]> = {
    spots: (spots ?? []).filter((s) => has(s.name, s.tagline, s.category)).map((s) => ({
      key: s._id, Icon: MapPin, photo: spotPhoto(s.photoKey), title: s.name, subtitle: s.tagline, rating: s.rating, pin: { lat: s.lat, lng: s.lng, rideTo: s.slug },
      open: () => router.push({ pathname: '/tourist/spots/[slug]', params: { slug: s.slug } }),
    })),
    stays: (stays ?? []).filter((r) => has(r.name, r.description)).map((r) => ({
      key: r._id, Icon: Hotel, photo: stayCover(r.cover, r.demoMedia), placeholder: <StayPlaceholder stayType={r.stayType} name={r.name} iconSize={40} />, title: r.name, subtitle: r.description, rating: r.rating,
      pin: r.location ? { ...r.location, rideTo: `resort:${r._id}` } : undefined,
      badge: TIER_BADGE[r.tier] ? <Badge label={t(TIER_BADGE[r.tier]!.label)} tone={TIER_BADGE[r.tier]!.tone} /> : r.kmFromTown != null ? <TownDistance km={r.kmFromTown} /> : undefined,
      open: () => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: r._id } }),
    })),
    food: food.results.map((r) => ({
      key: r._id, Icon: UtensilsCrossed, photo: imageUri(r.photoUrl), title: r.name, subtitle: `${r.cuisine} · ${r.openingHours}`,
      pin: r.location ? { ...r.location, rideTo: `restaurant:${r._id}` } : undefined,
      open: () => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } }),
    })),
    // A route has no photo of its own: show the first of its stops that has one.
    tours: (tours ?? []).filter((x) => has(x.name, x.stopNames.join(' '))).map((x) => ({
      key: x._id, Icon: Route, photo: x.stops.map((slug) => spotCover(photoKeyOf.get(slug) ?? slug)).find(Boolean) ?? null, title: x.name, subtitle: x.stopNames.join(' → '),
      badge: <Badge label={t(TRIP_LABEL[x.trip])} tone="success" />,
      open: () => router.push({ pathname: '/tourist/tours/[tourId]', params: { tourId: x._id } }),
    })),
    guides: (guides ?? []).filter((g) => has(g.name, g.bio, g.specialties.join(' '))).map((g) => {
      const price = t('{amount} / hour', { amount: pesoExact(g.rates.hourly) });
      return {
        key: g._id, Icon: UserCheck, photo: g.photoUrl ?? null, title: g.name, subtitle: g.bio, rating: g.ratingCount ? g.rating : undefined, price,
        badge: <Text weight="bold" className="text-sm text-primary">{price}</Text>,
        open: () => router.push({ pathname: '/tourist/guides/[guideId]', params: { guideId: g._id } }),
      };
    }),
  };
  const loading = spots === undefined || launch === undefined || (on('stays') && stays === undefined) || food.status === 'LoadingFirstPage' || (!!search && food.status === 'LoadingMore');
  const shown = KINDS.filter((k) => (kind === 'all' || kind === k.id) && found[k.id].length > 0);
  // Photos to look around; a list once the person searches or picks a kind.
  const browsing = kind === 'all' && !q.trim();
  const choose = (item: Item) => { rememberSearch(q); item.open(); };
  const chips = map ? KINDS.filter((k) => onMap(k.id)) : KINDS;
  const pinned = map ? shown.flatMap(({ id, tone }) => onMap(id) ? found[id].flatMap((item): MapItem[] => item.pin ? [{ ...item, pin: item.pin, symbol: ON_MAP[id], tone }] : []) : []) : [];
  const toggleMap = () => {
    if (!map && kind !== 'all' && !onMap(kind)) setKind('all');
    setMap(!map);
  };

  return (
    <Screen
      scroll={!map}
      header={
        <Box>
          <PageTitle title={t('Explore')} right={<Box className="flex-row gap-2"><CartButton hideWhenEmpty /><SafetyButton /></Box>} />
          <Box className="flex-row items-center gap-2 px-6 pt-3">
            <Box className="flex-1"><SearchBar ref={input} placeholder={t('Search beaches, stays, food…')} value={q} onChangeText={setQ} onSubmit={() => rememberSearch(q)} /></Box>
            <Pressable accessibilityRole="button" accessibilityLabel={map ? t('Show photos') : t('Show map')} onPress={toggleMap}
              className="min-h-14 min-w-14 items-center justify-center rounded-3xl bg-white px-2 shadow-soft active:opacity-80">
              {map ? <LayoutGrid size={20} color={colors.primary} /> : <MapIcon size={20} color={colors.primary} />}
              <Text weight="bold" className="text-[11px] text-primary">{map ? t('Photos') : t('Map')}</Text>
            </Pressable>
          </Box>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerClassName="gap-2 px-6 py-4">
            <Chip label={t('All')} selected={kind === 'all'} onPress={() => setKind('all')} />
            {chips.map((k) => <Chip key={k.id} label={t(k.label)} selected={kind === k.id} onPress={() => setKind(k.id)} />)}
          </ScrollView>
        </Box>
      }
      onEndReached={!map && kind === 'food' && food.status === 'CanLoadMore' ? () => food.loadMore(12) : undefined}>
      {map ? <ExploreMap items={pinned} loading={loading || q.trim() !== search} canRide={canRide} onOpen={choose} /> : <>
      {!q ? <RecentSearches onPick={setQ} /> : null}
      <Box className={browsing ? 'gap-4' : 'gap-6 px-6'}>
        {shown.map(({ id, label, Icon, tone }) => {
          const items = found[id];
          const limit = browsing ? IN_ROW : kind === 'all' ? IN_SEARCH : items.length;
          const seeAll = items.length > limit || (id === 'food' && kind === 'all' && food.status === 'CanLoadMore');
          return browsing ? (
            <Box key={id}>
              <SectionHeader title={t(label)} action={seeAll ? t('See all') : undefined} onAction={() => setKind(id)} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-6 pb-3">
                {items.slice(0, limit).map((item) => id === 'guides'
                  ? <GuideCard key={item.key} item={item} onPress={item.open} />
                  : <PhotoCard key={item.key} photo={item.photo} placeholder={item.placeholder} Icon={Icon} tone={tone} title={item.title} subtitle={item.subtitle} rating={item.rating} badge={item.badge} onPress={item.open} />)}
              </ScrollView>
            </Box>
          ) : (
            <Box key={id} className="gap-3">
              <Box className="-mx-6 -mb-3"><SectionHeader title={t(label)} action={seeAll && kind === 'all' ? t('See all') : undefined} onAction={() => setKind(id)} /></Box>
              {items.slice(0, limit).map((item) => (
                <PlaceRow key={item.key} photo={item.photo} placeholder={item.placeholder} Icon={Icon} tone={tone} title={item.title} subtitle={item.subtitle} rating={item.rating} badge={item.badge} onPress={() => choose(item)} />
              ))}
            </Box>
          );
        })}
        {shown.length === 0 ? (loading || q.trim() !== search ? <Loading /> : <EmptyState title={search ? t('Nothing matches') : t('Nothing here yet')} body={search ? t('Try another word.') : t('Check back when this opens in Bolinao.')} />) : null}
      </Box>
      </>}
    </Screen>
  );
}

/** A person, not a place: a round portrait (or initials), rating and hourly rate. */
function GuideCard({ item, onPress }: { item: Item; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.title} onPress={onPress}
      className="w-40 items-center gap-2 rounded-card-lg bg-white p-4 shadow-soft data-[active=true]:opacity-90">
      <Avatar name={item.title} size={72} photoUrl={item.photo} />
      <Text weight="bold" numberOfLines={2} className="text-center">{item.title}</Text>
      {item.rating ? <Box className="items-center"><RatingPill value={item.rating} /></Box> : null}
      <Text weight="bold" className="text-center text-xs text-primary">{item.price}</Text>
    </Pressable>
  );
}
