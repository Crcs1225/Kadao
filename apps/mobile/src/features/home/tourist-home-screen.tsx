import { api } from '@kadao/backend/api';
import { colors, gradients } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  ArrowRight,
  Bike,
  ChevronRight,
  ClipboardList,
  Hotel,
  MapPin,
  Music,
  Radar,
  Route,
  Search,
  UserCheck,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, type ComponentRef, type ReactNode } from 'react';
import { AppState, useWindowDimensions, type ScrollView } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  LinearTransition,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, enterStep, GlassCard, MotionView, ProgressRing, RatingPill, SectionHeader, Text, TextButton } from '@/components/ui';
import { BookingRow } from '@/features/account/booking-row';
import { GettingStarted } from '@/features/home/getting-started';
import { SafetyButton } from '@/features/safety/safety-button';
import { RecommendedByKadao } from '@/features/trust/recommended';
import { Stories } from '@/features/home/stories';
import { WeatherCard } from '@/features/home/weather-card';
import { CartButton } from '@/features/restaurants/cart-button';
import { StayPlaceholder } from '@/features/resorts/stay-placeholder';
import {
  Badge,
  BadgeText,
  Box,
  Card,
  HStack,
  Icon as GIcon,
  Pressable,
  Skeleton,
  VStack,
} from '@/components/ui/gluestack';
import { greeting } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { spotPhoto, stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';
import { useTripPlan } from '@/lib/trip-plan';

type Spot = NonNullable<ReturnType<typeof useQuery<typeof api.catalog.spots>>>[number];
type FeaturedStay = NonNullable<ReturnType<typeof useQuery<typeof api.catalog.featuredStays>>>[number];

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
 * Tourist home: greeting, the way to search (in Explore), today's weather, the next booking, featured spots,
 * shortcuts to each open service, the trip plan, popular places and a ride.
 */
export function TouristHomeScreen() {
  const t = useT();
  const { tenantSlug, onDate, profile } = useTenant();
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const details = useQuery(api.me.details, {});
  // Nothing is offered until the launch status is known, so a closed service never flashes in.
  const on = (service: Service) => launch != null && (launch.services as Partial<Record<Service, boolean>>)[service] !== false;
  // Open even before rides can be booked: the trip can be saved for a reminder (2026-12-16).
  const rides = on('rides');
  const spots = useQuery(api.catalog.spots, { tenantSlug });
  const stays = useQuery(api.catalog.featuredStays, on('stays') ? { tenantSlug } : 'skip');
  const bookings = useQuery(api.myBookings.list, { type: 'all', today: onDate });
  const activeRide = bookings?.rows.find((row) => row.phase === 'active' && (row.type === 'ride' || row.type === 'tour'));
  const next = activeRide ?? bookings?.rows.find((b) => b.phase === 'active') ?? bookings?.rows.find((b) => b.phase === 'upcoming');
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

  // The greeting fades and lifts as the page scrolls; the search bar stays pinned.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const greetStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 60], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(scrollY.value, [0, 60], [0, -12], Extrapolation.CLAMP) }],
  }));
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [60, 100], [0, 1], Extrapolation.CLAMP) }));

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
          <HStack className="items-center justify-between gap-2 px-6 pt-4">
            <HStack className="min-w-0 flex-1 items-center gap-1.5">
              <GIcon as={MapPin} size="xs" className="text-primary" />
              <Text weight="semibold" numberOfLines={1} className="shrink text-sm text-muted">
                {t('Exploring {town}', { town })}
              </Text>
            </HStack>
            <CartButton hideWhenEmpty />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Profile')}
              onPress={() => router.navigate('/tourist/profile')}
              className="ml-2 rounded-full data-[active=true]:opacity-75">
              <Avatar name={profile?.name ?? 'K'} photoUrl={details?.photoUrl} size={48} />
            </Pressable>
          </HStack>
          {/* On its own line: beside the cart and the photo a name was cut. */}
          <Text weight="extrabold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} className="mt-1 px-6 text-[26px] leading-9 tracking-tight">
            {t(greeting())}
            {firstName ? `, ${firstName}!` : '!'}
          </Text>
        </Animated.View>

        <Box className="px-6 pb-3 pt-4">
          {/* White behind the pinned search once the page scrolls under it. */}
          <Animated.View pointerEvents="none" className="border-b border-line bg-white" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, barStyle]} />
          <HStack className="items-center gap-2">
            {/* Explore has the app's one search (2026-12-15); a new value each time opens it ready to type. */}
            <Pressable accessibilityRole="search" accessibilityLabel={t('Search places, tours, food…')}
              onPress={() => router.navigate({ pathname: '/tourist/explore', params: { focus: String(Date.now()) } })}
              className="min-h-14 min-w-0 flex-1 flex-row items-center gap-3 rounded-full bg-white px-5 shadow-soft data-[active=true]:opacity-80">
              <GIcon as={Search} size="lg" className="text-primary" />
              <Text numberOfLines={1} className="min-w-0 flex-1 text-base text-muted">{t('Search places, food…')}</Text>
            </Pressable>
            <SafetyButton />
          </HStack>
        </Box>

        <Box>
          {center ? (
            <Box className="mt-1 px-6">
              <WeatherCard lat={center.lat} lng={center.lng} town={town} />
            </Box>
          ) : null}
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
            <HStack className="mx-6 gap-1 rounded-card-lg bg-accent/30 px-2 pb-2 pt-4">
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
              <HomeCarousel items={featured} renderCard={(spot) => <SpotCard spot={spot} />} />
            </MotionView>
          ) : null}

          {stays?.length ? (
            <MotionView entering={enterStep(3)} className="mt-7">
              <SectionHeader title={t('Featured stays')} action={t('See all')} onAction={() => router.push('/tourist/resorts')} />
              <HomeCarousel key={stays.map((stay) => stay._id).join(',')} items={stays} autoAdvance
                renderCard={(stay) => <FeaturedStayCard stay={stay} />} />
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
                  className="w-28 items-center gap-1.5 pb-2 data-[active=true]:scale-95">
                  <Box className="h-11 w-11 items-center justify-center rounded-full border-2 border-dashed border-line bg-white">
                    <GIcon as={Icon} size="md" className="text-muted" />
                  </Box>
                  <Text weight="bold" className="text-center text-xs text-muted">{t(label)}</Text>
                </Pressable>
              ))}
            </HStack>
          </MotionView>
        </Box>
      </Animated.ScrollView>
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
            <GIcon as={ClipboardList} size="md" className="text-on-accent" />
          </ProgressRing>
          <VStack className="flex-1">
            <Text weight="bold" className="text-base">
              {t('My trip plan')}
            </Text>
            <Text className="text-xs text-muted">{items.length ? t('{done} of {total} done', { done, total: items.length }) : t('List the places you want to see')}</Text>
          </VStack>
          <GIcon as={ChevronRight} size="md" className="text-on-accent" />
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
            <Text weight="bold" numberOfLines={2}>
              {spot.name}
            </Text>
            <Text numberOfLines={1} className="text-xs text-muted">
              {spot.tagline}
            </Text>
            <RatingPill value={spot.rating} count={spot.reviewCount} />
          </VStack>
          <Box className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/40">
            <GIcon as={ChevronRight} size="sm" className="text-on-accent" />
          </Box>
        </Card>
      </Pressable>
    </MotionView>
  );
}

/** Swipeable cards that snap, tilt and dip as they leave the centre. */
function HomeCarousel<Item extends { _id: string }>({ items, autoAdvance = false, renderCard }: {
  items: Item[];
  autoAdvance?: boolean;
  renderCard: (item: Item) => ReactNode;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(Math.round(width * 0.72), 320);
  const gap = 16;
  const step = cardWidth + gap;
  const side = (width - cardWidth) / 2;
  const scrollView = useRef<ComponentRef<typeof ScrollView>>(null);
  const page = useRef(0);
  const touching = useRef(false);
  const lastInteraction = useRef(0);
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });
  useEffect(() => {
    if (!autoAdvance || !focused || reduceMotion || items.length < 2) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active' || touching.current || Date.now() - lastInteraction.current < 5000) return;
      page.current = (page.current + 1) % items.length;
      scrollView.current?.scrollTo({ x: page.current * step, animated: true });
    }, 5000);
    return () => clearInterval(timer);
  }, [autoAdvance, focused, reduceMotion, items.length, step]);

  return (
    <Box>
      <Animated.ScrollView
        ref={scrollView}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        onScroll={onScroll}
        onTouchStart={() => { touching.current = true; }}
        onTouchEnd={() => { touching.current = false; lastInteraction.current = Date.now(); }}
        onTouchCancel={() => { touching.current = false; lastInteraction.current = Date.now(); }}
        onScrollEndDrag={(event) => {
          page.current = Math.max(0, Math.min(items.length - 1, Math.round(event.nativeEvent.contentOffset.x / step)));
          lastInteraction.current = Date.now();
        }}
        onMomentumScrollEnd={(event) => {
          page.current = Math.max(0, Math.min(items.length - 1, Math.round(event.nativeEvent.contentOffset.x / step)));
        }}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: side,
          gap,
          paddingVertical: 12,
        }}>
        {items.map((item, index) => (
          <CarouselCard key={item._id} index={index} width={cardWidth} step={step} scrollX={scrollX}>
            {renderCard(item)}
          </CarouselCard>
        ))}
      </Animated.ScrollView>
      <HStack className="justify-center gap-1.5">
        {items.map((item, index) => (
          <PageDot key={item._id} index={index} step={step} scrollX={scrollX} />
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

function CarouselCard({ children, index, width, step, scrollX }: {
  children: ReactNode; index: number; width: number; step: number; scrollX: SharedValue<number>;
}) {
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

  return <Animated.View style={[{ width }, style]}>{children}</Animated.View>;
}

function SpotCard({ spot }: { spot: Spot }) {
  const t = useT();
  return (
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
  );
}

function FeaturedStayCard({ stay }: { stay: FeaturedStay }) {
  const t = useT();
  const photo = stayCover(stay.cover, stay.demoMedia);
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={t('View details for {place}', { place: stay.name })}
      onPress={() => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: stay._id } })}
      className="overflow-hidden rounded-card-lg border-4 border-white bg-white shadow-soft data-[active=true]:opacity-90">
      <Box className="h-48 overflow-hidden">
        {photo ? <Image source={photo} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
          : <StayPlaceholder stayType={stay.stayType} name={stay.name} iconSize={36} />}
      </Box>
      <HStack className="min-h-16 items-center gap-2 px-4 py-2">
        <Text weight="extrabold" numberOfLines={2} className="min-w-0 flex-1 text-base">{stay.name}</Text>
        <GIcon as={ChevronRight} size="sm" className="text-primary" />
      </HStack>
    </Pressable>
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
        <Text weight="extrabold" numberOfLines={1} adjustsFontSizeToFit className="text-xl leading-6 text-ink">{t('Private ride')}</Text>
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
