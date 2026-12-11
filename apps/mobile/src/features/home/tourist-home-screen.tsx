import { api } from '@kadao/backend/api';
import { colors, gradients } from '@kadao/ui';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { Bell, CarFront, Heart, Hotel, Radar, Route, ShieldCheck, UserCheck, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Badge, Card, IconTile, PhotoCard, RatingPill, RoundButton, Screen, SearchLink, SectionHeader, sky, Text, WaveHeader, type Tone } from '@/components/ui';
import { BookingRow } from '@/features/account/booking-row';
import { CartButton } from '@/features/restaurants/cart-button';
import { TIER_BADGE } from '@/features/resorts/tier-badge';
import { greeting } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { imageUri, spotPhoto, stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';

const SHOWN = 8;
type Service = 'stays' | 'restaurants' | 'rides' | 'tours' | 'guides';

/** One color per service, the same on every page. */
const ACTIONS: { label: string; Icon: LucideIcon; tone: Tone; href: Href; service?: Service }[] = [
  { label: 'Ride', Icon: CarFront, tone: 'primary', href: '/tourist/book-ride', service: 'rides' },
  { label: 'Stays', Icon: Hotel, tone: 'pink', href: '/tourist/resorts', service: 'stays' },
  { label: 'Food', Icon: UtensilsCrossed, tone: 'warning', href: '/tourist/restaurants', service: 'restaurants' },
  { label: 'Tours', Icon: Route, tone: 'success', href: '/tourist/tours', service: 'tours' },
  { label: 'Guides', Icon: UserCheck, tone: 'accent', href: '/tourist/guides', service: 'guides' },
  { label: 'Live map', Icon: Radar, tone: 'primary', href: '/tourist/live' },
  { label: 'Favorites', Icon: Heart, tone: 'pink', href: '/tourist/favorites' },
];

/**
 * Tourist home (2026-12-10): the sea and a greeting, search, every service in its own color, the next booking,
 * then places to go, stay and eat.
 */
export function TouristHomeScreen() {
  const t = useT();
  const { tenantSlug, onDate, profile } = useTenant();
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const on = (service: Service) => (launch?.services as Partial<Record<Service, boolean>> | undefined)?.[service] !== false;
  const resorts = useQuery(api.catalog.resorts, on('stays') ? { tenantSlug, onDate } : 'skip');
  const restaurants = usePaginatedQuery(api.restaurants.list, on('restaurants') ? { tenantSlug, q: '', method: 'any' } : 'skip', { initialNumItems: SHOWN });
  const spots = useQuery(api.catalog.spots, { tenantSlug, featuredOnly: true });
  const bookings = useQuery(api.myBookings.list, { type: 'all', today: onDate });
  const unread = useQuery(api.notifications.unreadCount, {}) ?? 0;
  const next = bookings?.rows.find((b) => b.phase === 'active') ?? bookings?.rows.find((b) => b.phase === 'upcoming');
  const firstName = profile?.name.split(' ')[0] ?? '';

  return (
    <Screen topColor={sky()[0]}>
      <WaveHeader>
        <View className="flex-row items-center gap-2">
          <Text weight="semibold" className="flex-1 text-sm text-white">{t('Welcome to Bolinao')}</Text>
          <CartButton hideWhenEmpty />
          <RoundButton Icon={Bell} label={t('Notifications')} count={unread} onPress={() => router.push('/tourist/updates')} />
        </View>
        <Text weight="extrabold" accessibilityRole="header" className="mt-2 text-3xl leading-9 tracking-tight text-white">
          {t(greeting())}{firstName ? `, ${firstName}` : ''}! 👋
        </Text>
        <Text weight="medium" className="mb-4 mt-1 text-base text-white">{t('Where are we going today?')}</Text>
        <SearchLink placeholder={t('Search beaches, stays, food…')} onPress={() => router.navigate({ pathname: '/tourist/explore', params: { focus: String(Date.now()) } })} />
      </WaveHeader>

      <View className="flex-row flex-wrap px-4">
        {ACTIONS.filter((a) => !a.service || on(a.service)).map((a) => (
          <Pressable key={a.label} accessibilityRole="button" accessibilityLabel={t(a.label)} onPress={() => router.push(a.href)} className="mb-4 w-1/4 items-center gap-2 active:opacity-70">
            <IconTile Icon={a.Icon} tone={a.tone} size={60} />
            <Text weight="semibold" className="text-center text-xs" numberOfLines={1}>{t(a.label)}</Text>
          </Pressable>
        ))}
      </View>

      {next ? (
        <View className="mt-3 gap-3 px-6">
          <Text weight="bold" accessibilityRole="header" className="text-lg">{next.phase === 'active' ? t('Happening now') : t('Coming up')}</Text>
          <BookingRow row={next} />
        </View>
      ) : null}

      {(spots ?? []).length > 0 ? (
        <View className="mt-7">
          <SectionHeader title={t('Places to love')} action={t('See all')} onAction={() => router.navigate('/tourist/explore')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-6">
            {(spots ?? []).map((s) => <SpotCard key={s._id} name={s.name} tagline={s.tagline} rating={s.rating} photo={spotPhoto(s.photoKey, 500)} onPress={on('rides') ? () => router.push({ pathname: '/tourist/book-ride', params: { to: s.slug } }) : undefined} />)}
          </ScrollView>
        </View>
      ) : null}

      {on('stays') ? (
        <View className="mt-8">
          <SectionHeader title={t('Resorts & stays')} action={t('See all')} onAction={() => router.push('/tourist/resorts')} />
          <Shelf loading={resorts === undefined} empty={resorts?.length === 0 ? t('No resorts listed yet.') : null}>
            {(resorts ?? []).slice(0, SHOWN).map((r) => (
              <PhotoCard key={r._id} photo={stayCover(r.cover, r.demoMedia, 600)} Icon={Hotel} tone="pink" title={r.name} subtitle={r.canBookOnline ? t('Book online') : t('Inquiry only')} rating={r.rating}
                badge={<Badge label={t(TIER_BADGE[r.tier].label)} tone={TIER_BADGE[r.tier].tone} />}
                onPress={() => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: r._id } })} />
            ))}
          </Shelf>
        </View>
      ) : null}

      {on('restaurants') ? (
        <View className="mt-8">
          <SectionHeader title={t('Hungry?')} action={t('See all')} onAction={() => router.push('/tourist/restaurants')} />
          <Shelf loading={restaurants.status === 'LoadingFirstPage'} empty={restaurants.status === 'Exhausted' && restaurants.results.length === 0 ? t('No restaurants listed yet.') : null}>
            {restaurants.results.slice(0, SHOWN).map((r) => (
              <PhotoCard key={r._id} photo={imageUri(r.photoUrl)} Icon={UtensilsCrossed} tone="warning" title={r.name} subtitle={r.cuisine}
                onPress={() => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } })} />
            ))}
          </Shelf>
        </View>
      ) : null}

      <View className="mt-8 px-6">
        <Card className="flex-row items-center gap-4">
          <IconTile Icon={ShieldCheck} tone="success" size={48} />
          <View className="flex-1">
            <Text weight="bold">{t('Kadao Verified')}</Text>
            <Text className="text-xs text-muted">{t('Kadao-set prices and screened drivers for your safety.')}</Text>
          </View>
        </Card>
      </View>
    </Screen>
  );
}

export function SpotCard({ name, tagline, rating, photo, onPress }: { name: string; tagline: string; rating: number; photo: string; onPress?: () => void }) {
  const t = useT();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Book a ride to {place}', { place: name })} disabled={!onPress} onPress={onPress} className="h-[230px] w-[190px] overflow-hidden rounded-section bg-primary-soft active:opacity-90">
      <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
      <View className="absolute right-3 top-3"><RatingPill value={rating} glass /></View>
      <LinearGradient colors={[...gradients.photoCaption]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingBottom: 14, paddingTop: 40 }}>
        <Text weight="bold" className="text-white">{name}</Text>
        <Text className="text-xs text-white" numberOfLines={1}>{tagline}</Text>
        {onPress ? <View className="mt-2 flex-row items-center gap-1 self-start rounded-full bg-white px-3 py-1"><CarFront size={12} color={colors.primary} /><Text weight="bold" className="text-[11px] text-primary">{t('Take me there')}</Text></View> : null}
      </LinearGradient>
    </Pressable>
  );
}

/** A sideways row of cards. */
function Shelf({ loading, empty, children }: { loading: boolean; empty: string | null; children: ReactNode }) {
  if (loading) return <ActivityIndicator className="my-6" color={colors.primary} />;
  if (empty) return <Text className="px-6 text-sm text-muted">{empty}</Text>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-6 pb-2">{children}</ScrollView>;
}
