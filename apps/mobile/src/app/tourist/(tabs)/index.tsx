import { api } from '@kadao/backend/api';
import { colors, gradients } from '@kadao/ui';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronRight, Hotel, MapPin, Radar, Route, ShieldCheck, User, UtensilsCrossed } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Badge, Card, GradientCard, IconBox, RatingPill, Screen, SectionHeader, Text } from '@/components/ui';
import { TIER_BADGE } from '@/features/resorts/tier-badge';
import { greeting } from '@/lib/format';
import { imageUri, spotPhoto, stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';
import { useT } from '@/lib/i18n';

const SHOWN = 8;

/**
 * Tourist home (2026-12-08): first the catalogs (where to stay, where to eat), then transportation
 * (book a private ride, tour packages, the live map, a ride to a featured spot).
 */
export default function Home() {
  const t = useT();
  const { tenantSlug, onDate, profile } = useTenant();
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const on = (service: 'stays' | 'restaurants' | 'rides' | 'tours') => launch?.services?.[service] !== false;
  const resorts = useQuery(api.catalog.resorts, on('stays') ? { tenantSlug, onDate } : 'skip');
  const restaurants = usePaginatedQuery(api.restaurants.list, on('restaurants') ? { tenantSlug, q: '', method: 'any' } : 'skip', { initialNumItems: SHOWN });
  const spots = useQuery(api.catalog.spots, { tenantSlug, featuredOnly: true });
  const firstName = profile?.name.split(' ')[0] ?? '';

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-6 pt-6">
        <View className="flex-1">
          <Text weight="medium" className="text-sm text-muted">
            {t("Welcome to Bolinao")}
          </Text>
          <Text weight="extrabold" className="text-2xl tracking-tight">
            {t(greeting())}
            {firstName ? `, ${firstName}!` : '!'} 👋
          </Text>
        </View>
        <Pressable
          accessibilityLabel={t("Profile")}
          onPress={() => router.push('/tourist/profile')}
          className="h-11 w-11 items-center justify-center rounded-full bg-white shadow-soft active:opacity-80">
          <User size={20} color={colors.ink} />
        </Pressable>
      </View>

      {/* Where to stay */}
      <View className="mt-8">
        <SectionHeader title={t("Resorts & stays")} action={on('stays') ? t('See all') : undefined} onAction={() => router.push('/tourist/resorts')} />
        {!on('stays') ? <ComingSoon what="Resort bookings" /> : (
          <Shelf loading={resorts === undefined} empty={resorts?.length === 0 ? 'No resorts listed yet.' : null}>
            {(resorts ?? []).slice(0, SHOWN).map((r) => (
              <PhotoCard
                key={r._id}
                photo={stayCover(r.cover, r.demoMedia, 600)}
                fallback={<Hotel size={28} color={colors.primary} />}
                title={r.name}
                subtitle={r.canBookOnline ? t('Book online') : t('Inquiry only')}
                rating={r.rating}
                badge={<Badge label={t(TIER_BADGE[r.tier].label)} tone={TIER_BADGE[r.tier].tone} />}
                onPress={() => router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: r._id } })}
              />
            ))}
          </Shelf>
        )}
      </View>

      {/* Where to eat */}
      <View className="mt-8">
        <SectionHeader title={t("Restaurants")} action={on('restaurants') ? t('See all') : undefined} onAction={() => router.push('/tourist/restaurants')} />
        {!on('restaurants') ? <ComingSoon what="Restaurant pre-orders" /> : (
          <Shelf
            loading={restaurants.status === 'LoadingFirstPage'}
            empty={restaurants.status === 'Exhausted' && restaurants.results.length === 0 ? 'No restaurants listed yet.' : null}>
            {restaurants.results.slice(0, SHOWN).map((r) => (
              <PhotoCard
                key={r._id}
                photo={imageUri(r.photoUrl)}
                fallback={<UtensilsCrossed size={28} color={colors.primary} />}
                title={r.name}
                subtitle={r.cuisine}
                onPress={() => router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: r._id } })}
              />
            ))}
          </Shelf>
        )}
      </View>

      {/* Getting around */}
      <View className="mt-10">
        <SectionHeader title={t("Transportation")} />
        <View className="gap-3 px-6">
          {on('rides') ? (
            <View className="flex-row">
              <GradientCard variant="ride" onPress={() => router.push('/tourist/book-ride')}>
                <IconBox tone="glass">
                  <MapPin size={22} color={colors.white} />
                </IconBox>
                <View>
                  <Text weight="bold" className="text-lg leading-tight text-white">
                    {t("Book a private ride")}
                  </Text>
                  <Text className="mt-1 text-xs text-white/80">{t("One-way, round trip, half-day or whole-day. Book ahead, pay online, track your driver.")}</Text>
                </View>
              </GradientCard>
            </View>
          ) : <ComingSoon what="Private rides" inset={false} />}
          {on('tours') ? (
            <Card onPress={() => router.push('/tourist/tours')} className="flex-row items-center gap-4">
              <IconBox>
                <Route size={22} color={colors.primary} />
              </IconBox>
              <View className="flex-1">
                <Text weight="bold">{t("Tour packages")}</Text>
                <Text className="text-xs text-muted">{t("Several stops in one day with a Kadao driver")}</Text>
              </View>
              <ChevronRight size={18} color={colors.faint} />
            </Card>
          ) : null}
          <Card onPress={() => router.push('/tourist/live')} className="flex-row items-center gap-4">
            <IconBox>
              <Radar size={22} color={colors.primary} />
            </IconBox>
            <View className="flex-1">
              <Text weight="bold">{t("Live map")}</Text>
              <Text className="text-xs text-muted">{t("Your driver or rider, right now")}</Text>
            </View>
            <ChevronRight size={18} color={colors.faint} />
          </Card>
        </View>

        {on('rides') && (spots ?? []).length > 0 ? (
          <View className="mt-6">
            <Text weight="semibold" className="mb-3 px-6 text-sm text-muted">{t("Ride to a featured spot")}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-6">
              {(spots ?? []).map((s) => (
                <Pressable
                  key={s._id}
                  accessibilityRole="button"
                  accessibilityLabel={`Book a ride to ${s.name}`}
                  onPress={() => router.push({ pathname: '/tourist/book-ride', params: { to: s.slug } })}
                  className="h-[200px] w-[180px] overflow-hidden rounded-card border border-line bg-white active:opacity-90">
                  <Image source={{ uri: spotPhoto(s.photoKey, 500) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
                  <View className="absolute right-3 top-3">
                    <RatingPill value={s.rating} glass />
                  </View>
                  <LinearGradient colors={[...gradients.photoCaption]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12 }}>
                    <Text weight="bold" className="text-white">
                      {s.name}
                    </Text>
                    <Text className="mt-1 text-xs text-white/70" numberOfLines={1}>{s.tagline}</Text>
                  </LinearGradient>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </View>

      <View className="mt-8 px-6">
        <Card className="flex-row items-center gap-4">
          <IconBox>
            <ShieldCheck size={22} color={colors.primary} />
          </IconBox>
          <View className="flex-1">
            <Text weight="bold" className="text-sm">
              {t("Kadao Verified")}
            </Text>
            <Text className="text-xs text-muted">{t("Kadao-set prices and screened drivers for your safety.")}</Text>
          </View>
        </Card>
      </View>
    </Screen>
  );
}

/** A horizontal row of catalog cards. */
function Shelf({ loading, empty, children }: { loading: boolean; empty: string | null; children: ReactNode }) {
  if (loading) return <ActivityIndicator className="my-6" color={colors.primary} />;
  if (empty) return <Text className="px-6 text-sm text-muted">{empty}</Text>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-6">
      {children}
    </ScrollView>
  );
}

function PhotoCard({ photo, fallback, title, subtitle, rating, badge, onPress }: {
  photo: string | null;
  fallback: ReactNode;
  title: string;
  subtitle: string;
  rating?: number;
  badge?: ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} className="w-[220px] overflow-hidden rounded-card border border-line bg-white active:opacity-90">
      <View className="h-[130px] w-full items-center justify-center bg-primary-soft">
        {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} /> : fallback}
        {rating ? (
          <View className="absolute right-3 top-3">
            <RatingPill value={rating} glass />
          </View>
        ) : null}
      </View>
      <View className="gap-1 p-4">
        <Text weight="bold" numberOfLines={1}>{title}</Text>
        <Text className="text-xs text-muted" numberOfLines={1}>{subtitle}</Text>
        {badge ? <View className="mt-1 flex-row">{badge}</View> : null}
      </View>
    </Pressable>
  );
}

function ComingSoon({ what, inset = true }: { what: string; inset?: boolean }) {
  const t = useT();
  return (
    <View className={inset ? 'px-6' : undefined}>
      <Card className="gap-1">
        <Text weight="bold">{what}: coming soon</Text>
        <Text className="text-xs text-muted">{t("Check back when this opens in Bolinao.")}</Text>
      </Card>
    </View>
  );
}
