import { api } from '@kadao/backend/api';
import { colors, gradients } from '@kadao/ui';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  ArrowRight,
  ShieldAlert,
  Bike,
  ChevronRight,
  ClipboardList,
  History,
  Hotel,
  MapPin,
  Music,
  Radar,
  Route,
  Search,
  UserCheck,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation,
  FadeInDown,
  FadeOut,
  interpolate,
  LinearTransition,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  ZoomIn,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip, EmptyState, enterStep, GlassCard, MotionView, ProgressRing, RatingPill, RoundButton, SectionHeader, Text, TextButton } from '@/components/ui';
import { BookingRow } from '@/features/account/booking-row';
import { GettingStarted } from '@/features/home/getting-started';
import { RecommendedByKadao } from '@/features/trust/recommended';
import { Stories } from '@/features/home/stories';
import { WeatherCard } from '@/features/home/weather-card';
import { CartButton } from '@/features/restaurants/cart-button';
import {
  Avatar,
  AvatarFallbackText,
  Badge,
  BadgeText,
  Box,
  Card,
  HStack,
  Icon as GIcon,
  Input,
  InputField,
  InputSlot,
  Pressable,
  Skeleton,
  VStack,
} from '@/components/ui/gluestack';
import { greeting } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { spotPhoto } from '@/lib/photos';
import { useTenant } from '@/lib/session';
import { useTripPlan } from '@/lib/trip-plan';

type Spot = NonNullable<ReturnType<typeof useQuery<typeof api.catalog.spots>>>[number];

type Service = 'stays' | 'restaurants' | 'rides' | 'tours' | 'guides';

/** Shortcuts; a service shows once it has opened in the town (launch status). */
const CATEGORIES: { label: string; Icon: LucideIcon; href: Href; tone: string; service?: Service }[] = [
  { label: 'Stays', Icon: Hotel, href: '/tourist/resorts', tone: 'bg-accent', service: 'stays' },
  { label: 'Food', Icon: UtensilsCrossed, href: '/tourist/restaurants', tone: 'bg-pink', service: 'restaurants' },
  { label: 'Tours', Icon: Route, href: '/tourist/tours', tone: 'bg-primary-soft', service: 'tours' },
  { label: 'Guides', Icon: UserCheck, href: '/tourist/guides', tone: 'bg-success-soft', service: 'guides' },
  { label: 'Live map', Icon: Radar, href: '/tourist/live', tone: 'bg-white' },
];

/** Coming soon (decided 2026-12-14): open the website page, where tourists ask to be told and businesses ask to join. */
const COMING_SOON: { label: string; Icon: LucideIcon; path: string }[] = [
  { label: 'Rentals', Icon: Bike, path: '/rentals' },
  { label: 'Entertainment', Icon: Music, path: '/entertainment' },
];
const WEB = (process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://kadao.app').replace(/\/$/, '');

const openSpot = (slug: string) => router.push({ pathname: '/tourist/spots/[slug]', params: { slug } });

/**
 * Tourist home: greeting, a search that answers in place, today's weather, the next booking, featured spots,
 * shortcuts to each open service, the trip plan, popular places and a ride.
 */
export function TouristHomeScreen() {
  const t = useT();
  const { tenantSlug, onDate, profile } = useTenant();
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  // Nothing is offered until the launch status is known, so a closed service never flashes in.
  const on = (service: Service) => launch != null && (launch.services as Partial<Record<Service, boolean>>)[service] !== false;
  const rides = on('rides') && launch?.settingsReady === true && (launch.faresReady || launch.demoPaymentsAvailable);
  const spots = useQuery(api.catalog.spots, { tenantSlug });
  const tours = useQuery(api.catalog.tours, rides ? { tenantSlug, onDate } : 'skip');
  const bookings = useQuery(api.myBookings.list, { type: 'all', today: onDate });
  const activeRide = bookings?.rows.find((row) => row.phase === 'active' && (row.type === 'ride' || row.type === 'tour'));
  const next = activeRide ?? bookings?.rows.find((b) => b.phase === 'active') ?? bookings?.rows.find((b) => b.phase === 'upcoming');
  const [query, setQuery] = useState('');
  const insets = useSafeAreaInsets();
  const firstName = profile?.name.split(' ')[0] ?? '';
  // The town comes from the tenant, so Home reads right in every town Kadao opens in.
  const town = tenantSlug.charAt(0).toUpperCase() + tenantSlug.slice(1);
  const featured = useMemo(() => spots?.filter((s) => s.featured) ?? [], [spots]);
  const popular = useMemo(() => (spots ?? []).filter((spot) => !spot.featured).sort((a, b) => b.rating - a.rating).slice(0, 6), [spots]);
  const center = useMemo(
    () => (spots?.length ? { lat: spots.reduce((t, s) => t + s.lat, 0) / spots.length, lng: spots.reduce((t, s) => t + s.lng, 0) / spots.length } : null),
    [spots],
  );
  const q = query.trim();

  // The greeting fades and lifts as the page scrolls; the search bar stays pinned.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const greetStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 60], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(scrollY.value, [0, 60], [0, -12], Extrapolation.CLAMP) }],
  }));
  const barStyle = useAnimatedStyle(() => ({ shadowOpacity: interpolate(scrollY.value, [60, 100], [0, 0.08], Extrapolation.CLAMP) }));

  return (
    <Box className="flex-1 bg-cream" style={{ paddingTop: insets.top }}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        stickyHeaderIndices={[1]}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled">
        <Animated.View style={greetStyle}>
          <HStack className="items-center justify-between gap-2 px-6 pt-6">
            <VStack className="min-w-0 flex-1 pr-3">
              <HStack className="items-center gap-1.5">
                <GIcon as={MapPin} size="xs" className="text-primary" />
                <Text weight="semibold" className="text-sm text-muted">
                  {t('Exploring {town}', { town })}
                </Text>
              </HStack>
              <Text weight="extrabold" numberOfLines={2} className="mt-1 text-[26px] leading-8 tracking-tight">
                {t(greeting())}
                {firstName ? `, ${firstName}!` : '!'}
              </Text>
            </VStack>
            <CartButton hideWhenEmpty />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Profile')}
              onPress={() => router.navigate('/tourist/profile')}
              className="ml-2 rounded-full data-[active=true]:opacity-75">
              <Avatar className="h-12 w-12 border-2 border-white shadow-soft">
                <AvatarFallbackText>{profile?.name ?? 'K'}</AvatarFallbackText>
              </Avatar>
            </Pressable>
          </HStack>
        </Animated.View>

        <Animated.View
          className="bg-cream px-6 pb-3 pt-4"
          style={[{ shadowColor: colors.ink, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }, barStyle]}>
          <HStack className="items-center gap-2">
            <Input className="flex-1">
              <InputSlot>
                <GIcon as={Search} size="lg" className="text-faint" />
              </InputSlot>
              <InputField
                value={query}
                onChangeText={setQuery}
                placeholder={t('Search places, tours, food…')}
                returnKeyType="search"
                aria-label={t('Search')}
                onSubmitEditing={() => remember(q)}
              />
              {query ? (
                <InputSlot accessibilityRole="button" accessibilityLabel={t('Clear search')} onPress={() => setQuery('')} hitSlop={8}>
                  <GIcon as={X} size="md" className="text-muted" />
                </InputSlot>
              ) : null}
            </Input>
            <RoundButton Icon={ShieldAlert} label={t('Safety')} onPress={() => router.push('/tourist/sos')} />
          </HStack>
          {!q ? <RecentSearches onPick={setQuery} /> : null}
        </Animated.View>

        {q ? (
          <SearchResults query={q} spots={spots ?? []} tours={tours ?? []} tenantSlug={tenantSlug} food={on('restaurants')} onPick={() => remember(q)} />
        ) : (
          <Box>
            {next?.phase === 'active' ? (
              <MotionView entering={enterStep(2)} className="mt-5 gap-3 px-6">
                <Text weight="bold" accessibilityRole="header" className="text-lg">{t('Happening now')}</Text>
                <BookingRow row={next} />
                {activeRide ? <TextButton title={t('Live map')} onPress={() => router.push({
                  pathname: '/tourist/live', params: { activity: activeRide.key.slice(2) },
                })} /> : null}
              </MotionView>
            ) : null}
            {rides ? (
              <MotionView entering={enterStep(2)} className="mt-4 px-6">
                <RideCta />
              </MotionView>
            ) : null}
            <MotionView entering={enterStep(4)} className="mt-6">
              <SectionHeader title={t('What do you need?')} />
              <HStack className="gap-1 px-4">
                {CATEGORIES.map(({ label, Icon, href, tone, service }) => {
                  const disabled = service ? !(service === 'rides' ? rides : on(service)) : false;
                  return (
                    <Pressable key={label} accessibilityRole="button" accessibilityLabel={t(label)}
                      accessibilityState={{ disabled }} disabled={disabled} onPress={() => router.push(href)}
                      className="min-w-0 flex-1 items-center gap-1.5 pb-2 data-[active=true]:scale-95 data-[disabled=true]:opacity-50">
                      <Box className={`h-11 w-11 items-center justify-center rounded-full border-2 border-white shadow-soft ${tone}`}>
                        <GIcon as={Icon} size="md" className="text-ink" />
                      </Box>
                      <Text weight="bold" className="text-center text-xs">{t(label)}</Text>
                    </Pressable>
                  );
                })}
              </HStack>
            </MotionView>

            {next?.phase === 'upcoming' ? (
              <MotionView entering={enterStep(2)} className="mt-5 gap-3 px-6">
                <Text weight="bold" accessibilityRole="header" className="text-lg">{t('Coming up')}</Text>
                <BookingRow row={next} />
              </MotionView>
            ) : null}
            {spots === undefined ? (
              <Box className="mt-7">
                <SectionHeader title={t('Featured spots')} />
                <HStack className="justify-center gap-4 overflow-hidden">
                  <Skeleton className="h-80 w-64 rounded-card-lg" />
                  <Skeleton className="h-72 w-64 rounded-card-lg" />
                </HStack>
              </Box>
            ) : featured.length ? (
              <MotionView entering={enterStep(3)} className="mt-7">
                <SectionHeader title={t('Featured spots')} />
                <SpotCarousel spots={featured} />
              </MotionView>
            ) : null}

            {popular.length ? (
              <Box className="mt-8">
                <SectionHeader title={t('Popular places')} />
                <Box className="gap-3 px-6">
                  {popular.map((spot, i) => (
                    <PlaceRow key={spot._id} spot={spot} index={i} />
                  ))}
                </Box>
              </Box>
            ) : null}

            <MotionView entering={enterStep(5)} className="mt-4 px-6">
              <PlanCard />
            </MotionView>

            {center ? (
              <MotionView entering={enterStep(1)} className="mt-3 px-6">
                <WeatherCard lat={center.lat} lng={center.lng} town={town} />
              </MotionView>
            ) : null}
            <MotionView entering={enterStep(2)} className="mt-5 px-6">
              <GettingStarted />
            </MotionView>

            <RecommendedByKadao />

            <Stories />

            <MotionView entering={enterStep(6)} className="mt-8">
              <SectionHeader title={t('Coming soon')} />
              <HStack className="gap-1 px-4">
                {COMING_SOON.map(({ label, Icon, path }) => (
                  <Pressable key={label} accessibilityRole="link" accessibilityLabel={`${t(label)}, ${t('Coming soon')}`}
                    onPress={() => void WebBrowser.openBrowserAsync(WEB + path).catch(() => undefined)}
                    className="min-w-0 flex-1 items-center gap-1.5 pb-2 data-[active=true]:scale-95">
                    <Box className="h-11 w-11 items-center justify-center rounded-full border-2 border-dashed border-line bg-white">
                      <GIcon as={Icon} size="md" className="text-muted" />
                    </Box>
                    <Text weight="bold" className="text-center text-xs text-muted">{t(label)}</Text>
                  </Pressable>
                ))}
                {/* Keeps the two tiles the same width as the ones above. */}
                <Box className="flex-1" /><Box className="flex-1" /><Box className="flex-1" />
              </HStack>
            </MotionView>
          </Box>
        )}
      </Animated.ScrollView>
    </Box>
  );
}

// Recent searches for this session (not saved): the last five submitted queries.
let recent: string[] = [];
const recentListeners = new Set<(r: string[]) => void>();
function remember(q: string) {
  if (q.length < 2) return;
  recent = [q, ...recent.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 5);
  recentListeners.forEach((l) => l(recent));
}

function RecentSearches({ onPick }: { onPick: (q: string) => void }) {
  const [items, setItems] = useState(recent);
  useEffect(() => {
    recentListeners.add(setItems);
    return () => {
      recentListeners.delete(setItems);
    };
  }, []);
  if (!items.length) return null;
  return (
    <Box className="mt-1 flex-row flex-wrap items-center gap-2 px-6">
      <GIcon as={History} size="xs" className="text-faint" />
      {items.map((r) => (
        <MotionView key={r} entering={ZoomIn.springify().damping(16)} exiting={FadeOut.duration(150)} layout={LinearTransition}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onPick(r)}
            className="flex-row items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 data-[active=true]:scale-95">
            <Text weight="semibold" className="text-xs text-muted">
              {r}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${r}`}
              hitSlop={6}
              onPress={() => {
                recent = recent.filter((x) => x !== r);
                recentListeners.forEach((l) => l(recent));
              }}>
              <GIcon as={X} size="2xs" className="text-faint" />
            </Pressable>
          </Pressable>
        </MotionView>
      ))}
    </Box>
  );
}

/** Shortcut into the trip plan, with how far along it is. */
function PlanCard() {
  const t = useT();
  const { items } = useTripPlan();
  const done = items.filter((i) => i.done).length;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/tourist/plan')} className="data-[active=true]:scale-[0.98]">
      <GlassCard className="rounded-card-lg">
        <HStack className="items-center gap-4 bg-accent/40 p-4">
          <ProgressRing value={items.length ? done / items.length : 0} size={52} stroke={6}>
            <GIcon as={ClipboardList} size="md" className="text-primary" />
          </ProgressRing>
          <VStack className="flex-1">
            <Text weight="bold" className="text-base">
              {t('My trip plan')}
            </Text>
            <Text className="text-xs text-muted">{items.length ? t('{done} of {total} done', { done, total: items.length }) : t('List the places you want to see')}</Text>
          </VStack>
          <GIcon as={ChevronRight} size="md" className="text-primary" />
        </HStack>
      </GlassCard>
    </Pressable>
  );
}

function PlaceRow({ spot, index }: { spot: Spot; index: number }) {
  const t = useT();
  return (
    <MotionView entering={enterStep(Math.min(index, 6))} layout={LinearTransition.springify().damping(18)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('View details for {place}', { place: spot.name })}
        onPress={() => openSpot(spot.slug)}
        className="data-[active=true]:scale-[0.98]">
        <Card size="sm" className="flex-row items-center gap-3">
          <Image source={{ uri: spotPhoto(spot.photoKey, 200) }} style={{ width: 64, height: 64, borderRadius: 16 }} contentFit="cover" />
          <VStack className="min-w-0 flex-1 gap-0.5">
            <Text weight="bold" numberOfLines={1}>
              {spot.name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted">
              {spot.tagline}
            </Text>
            <RatingPill value={spot.rating} count={spot.reviewCount} />
          </VStack>
          <Box className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft">
            <GIcon as={ChevronRight} size="sm" className="text-primary" />
          </Box>
        </Card>
      </Pressable>
    </MotionView>
  );
}

/** Swipeable spot cards that snap, tilt and dip as they leave the centre (kitchen-sink showcase 1). */
function SpotCarousel({ spots }: { spots: Spot[] }) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(Math.round(width * 0.72), 320);
  const gap = 16;
  const side = (width - cardWidth) / 2;
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });

  return (
    <Box>
      <Animated.ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + gap}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: side,
          gap,
          paddingVertical: 12,
        }}>
        {spots.map((spot, index) => (
          <SpotCard key={spot._id} spot={spot} index={index} width={cardWidth} step={cardWidth + gap} scrollX={scrollX} />
        ))}
      </Animated.ScrollView>
      <HStack className="justify-center gap-1.5">
        {spots.map((spot, index) => (
          <PageDot key={spot._id} index={index} step={cardWidth + gap} scrollX={scrollX} />
        ))}
      </HStack>
    </Box>
  );
}

/** Carousel page dot that stretches into a pill for the centred card. */
function PageDot({ index, step, scrollX }: { index: number; step: number; scrollX: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const t = interpolate(scrollX.value, [(index - 1) * step, index * step, (index + 1) * step], [0, 1, 0], Extrapolation.CLAMP);
    return { width: 6 + t * 16, opacity: 0.3 + t * 0.7 };
  });
  return <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: colors.primary }, style]} />;
}

function SpotCard({ spot, index, width, step, scrollX }: { spot: Spot; index: number; width: number; step: number; scrollX: SharedValue<number> }) {
  const t = useT();
  const style = useAnimatedStyle(() => {
    const range = [(index - 1) * step, index * step, (index + 1) * step];
    return {
      transform: [
        {
          rotate: `${interpolate(scrollX.value, range, [4, 0, -4], Extrapolation.CLAMP)}deg`,
        },
        {
          translateY: interpolate(scrollX.value, range, [16, 0, 16], Extrapolation.CLAMP),
        },
      ],
      opacity: interpolate(scrollX.value, range, [0.75, 1, 0.75], Extrapolation.CLAMP),
    };
  });

  return (
    <Animated.View style={[{ width }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('View details for {place}', { place: spot.name })}
        onPress={() => openSpot(spot.slug)}
        className="h-[320px] overflow-hidden rounded-card-lg border-4 border-white bg-white shadow-soft data-[active=true]:opacity-90">
        <Image source={{ uri: spotPhoto(spot.photoKey) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
        <Box className="absolute right-3 top-3">
          <RatingPill value={spot.rating} glass />
        </Box>
        <LinearGradient
          colors={[...gradients.photoCaption]}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            padding: 16,
            paddingTop: 48,
          }}>
          <Text weight="extrabold" numberOfLines={1} className="text-lg text-white">
            {spot.name}
          </Text>
          <Text numberOfLines={2} className="mt-0.5 text-xs text-white/80">
            {spot.tagline}
          </Text>
          <Badge className="mt-3 bg-white">
            <BadgeText>{t('View details')}</BadgeText>
            <ArrowRight size={12} color={colors.primary} />
          </Badge>
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

function RideCta() {
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Book a private ride')}
      onPress={() => router.push('/tourist/book-ride')}
      className="min-h-[120px] flex-row items-center gap-2 overflow-hidden rounded-section border border-line bg-primary-soft px-4 py-3 data-[active=true]:opacity-80">
      <VStack className="min-w-0 flex-1 items-start gap-2">
        <Text weight="extrabold" className="text-xl leading-6 text-ink">{t('Book a private ride')}</Text>
        <HStack className="items-center gap-1.5">
          <Text weight="bold" className="text-sm text-ink">{t('Book a ride')}</Text>
          <ChevronRight size={16} color={colors.ink} />
        </HStack>
      </VStack>
      <Image
        accessible={false}
        source={require('../../../assets/images/ride-card-tricycle.webp')}
        style={{ width: 112, height: 94 }}
        contentFit="contain"
      />
    </Pressable>
  );
}

type Tour = NonNullable<ReturnType<typeof useQuery<typeof api.catalog.tours>>>[number];
type Kind = 'all' | 'places' | 'tours' | 'food';

/** The matching part of `text` in bold blue, the rest as is. */
function Highlight({ text, query, className }: { text: string; query: string; className?: string }) {
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (i < 0 || !query) return <Text className={className}>{text}</Text>;
  return (
    <Text className={className}>
      {text.slice(0, i)}
      <Text weight="extrabold" className="text-primary">
        {text.slice(i, i + query.length)}
      </Text>
      {text.slice(i + query.length)}
    </Text>
  );
}

/** One search across places, tours and restaurants, with type chips and rows that glide into place. */
function SearchResults({ query, spots, tours, tenantSlug, food: foodOpen, onPick }: {
  query: string; spots: Spot[]; tours: Tour[]; tenantSlug: string; food: boolean; onPick: () => void;
}) {
  const t = useT();
  const [kind, setKind] = useState<Kind>('all');
  const ql = query.toLowerCase();
  // The server filters after paging, so a search reads at most three pages; and it waits for typing to pause.
  const foodQuery = useDebounced(query, 350);
  const food = usePaginatedQuery(api.restaurants.list, foodOpen ? { tenantSlug, q: foodQuery, method: 'any' } : 'skip', { initialNumItems: 24 });
  const pagesFor = useRef({ q: '', pages: 0 });
  useEffect(() => {
    if (pagesFor.current.q !== foodQuery) pagesFor.current = { q: foodQuery, pages: 0 };
    if (food.status === 'CanLoadMore' && pagesFor.current.pages < 2) {
      pagesFor.current.pages += 1;
      food.loadMore(24);
    }
  }, [food, foodQuery]);
  const places = spots.filter((s) => `${s.name} ${s.tagline} ${s.category}`.toLowerCase().includes(ql));
  const tourHits = tours.filter((tour) => `${tour.name} ${tour.stopNames.join(' ')}`.toLowerCase().includes(ql));
  const counts = { all: places.length + tourHits.length + food.results.length, places: places.length, tours: tourHits.length, food: food.results.length };
  const show = (k: Kind) => kind === 'all' || kind === k;

  return (
    <Box className="gap-3 px-6 pt-1">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
        {(['all', 'places', 'tours', 'food'] as const).map((k) => (
          <Chip
            key={k}
            label={`${t(k === 'all' ? 'All' : k === 'places' ? 'Places' : k === 'tours' ? 'Tours' : 'Food')} ${counts[k]}`}
            selected={kind === k}
            onPress={() => setKind(k)}
          />
        ))}
      </ScrollView>
      {counts[kind] === 0 && (!foodOpen || (foodQuery === query && food.status !== 'LoadingFirstPage' && food.status !== 'LoadingMore')) ? (
        <EmptyState title={t('No matches')} body={t('Try another name or a shorter word.')} />
      ) : null}

      {show('places')
        ? places.map((spot) => (
            <ResultRow
              key={spot._id}
              image={spotPhoto(spot.photoKey, 200)}
              Glyph={MapPin}
              title={spot.name}
              sub={spot.tagline}
              tag={t('Place')}
              query={query}
              onPress={() => {
                onPick();
                openSpot(spot.slug);
              }}
            />
          ))
        : null}
      {show('tours')
        ? tourHits.map((tour) => (
            <ResultRow
              key={tour._id}
              Glyph={Route}
              title={tour.name}
              sub={tour.stopNames.join(' → ')}
              tag={t('Tour')}
              query={query}
              onPress={() => {
                onPick();
                router.push({ pathname: '/tourist/tours/[tourId]', params: { tourId: tour._id } });
              }}
            />
          ))
        : null}
      {show('food')
        ? food.results.map((r) => (
            <ResultRow
              key={r._id}
              image={r.photoUrl}
              Glyph={UtensilsCrossed}
              title={r.name}
              sub={r.cuisine}
              tag={t('Food')}
              query={query}
              onPress={() => {
                onPick();
                router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } });
              }}
            />
          ))
        : null}
    </Box>
  );
}

function ResultRow({
  image,
  Glyph,
  title,
  sub,
  tag,
  query,
  onPress,
}: {
  image?: string | null;
  Glyph: LucideIcon;
  title: string;
  sub: string;
  tag: string;
  query: string;
  onPress?: () => void;
}) {
  return (
    <MotionView entering={FadeInDown.duration(220)} exiting={FadeOut.duration(150)} layout={LinearTransition.springify().damping(18)}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={!onPress} onPress={onPress} className="data-[active=true]:scale-[0.98]">
        <Card size="sm" className="flex-row items-center gap-3">
          {image ? (
            <Image source={{ uri: image }} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="cover" />
          ) : (
            <Box className="h-[52px] w-[52px] items-center justify-center rounded-input bg-primary-soft">
              <GIcon as={Glyph} size="lg" className="text-primary" />
            </Box>
          )}
          <VStack className="min-w-0 flex-1">
            <Highlight text={title} query={query} className="font-sans-bold text-[15px]" />
            <Text numberOfLines={1} className="text-xs text-muted">
              {sub}
            </Text>
          </VStack>
          <Badge className="bg-cream">
            <BadgeText className="text-muted">{tag}</BadgeText>
          </Badge>
        </Card>
      </Pressable>
    </MotionView>
  );
}

/** `value`, once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}
