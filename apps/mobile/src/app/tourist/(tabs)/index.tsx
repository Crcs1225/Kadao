import { api } from '@kadao/backend/api';
import { colors, gradients } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronRight, Hotel, MapPin, Radar, Route, ShieldCheck, User, UtensilsCrossed } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import { Card, GradientCard, IconBox, RatingPill, Screen, SectionHeader, Text } from '@/components/ui';
import { greeting } from '@/lib/format';
import { spotPhoto } from '@/lib/photos';
import { useTenant } from '@/lib/session';

/** Draft 01 — Home. */
export default function Home() {
  const { tenantSlug, profile } = useTenant();
  const spots = useQuery(api.catalog.spots, { tenantSlug, featuredOnly: true });
  const firstName = profile?.name.split(' ')[0] ?? '';

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-6 pt-6">
        <View>
          <Text weight="medium" className="text-sm text-muted">
            Welcome to Bolinao
          </Text>
          <Text weight="extrabold" className="text-2xl tracking-tight">
            {greeting()}
            {firstName ? `, ${firstName}!` : '!'} 👋
          </Text>
        </View>
        <Pressable
          accessibilityLabel="Profile"
          onPress={() => router.push('/tourist/profile')}
          className="h-11 w-11 items-center justify-center rounded-full bg-white shadow-soft active:opacity-80">
          <User size={20} color={colors.ink} />
        </Pressable>
      </View>

      <View className="mt-8 flex-row gap-4 px-6">
        <GradientCard variant="ride" onPress={() => router.push('/tourist/book-ride')}>
          <IconBox tone="glass">
            <MapPin size={22} color={colors.white} />
          </IconBox>
          <View>
            <Text weight="bold" className="text-lg leading-tight text-white">
              Book a{'\n'}Ride
            </Text>
            <Text className="mt-1 text-xs text-white/80">Private rides with Kadao drivers</Text>
          </View>
        </GradientCard>
        <GradientCard variant="resort" onPress={() => router.push('/tourist/resorts')}>
          <IconBox tone="white">
            <Hotel size={22} color={colors.primary} />
          </IconBox>
          <View>
            <Text weight="bold" className="text-lg leading-tight">
              Browse{'\n'}Resorts
            </Text>
            <Text className="mt-1 text-xs text-muted">Verified local stays</Text>
          </View>
        </GradientCard>
      </View>

      <View className="mt-4 px-6">
        <Card onPress={() => router.push('/tourist/tours')} className="flex-row items-center gap-4">
          <IconBox>
            <Route size={22} color={colors.primary} />
          </IconBox>
          <View className="flex-1">
            <Text weight="bold">Tour packages</Text>
            <Text className="text-xs text-muted">Kadao tour packages · cash to your driver</Text>
          </View>
          <ChevronRight size={18} color={colors.faint} />
        </Card>
        <Card onPress={() => router.push('/tourist/restaurants')} className="mt-3 flex-row items-center gap-4">
          <IconBox>
            <UtensilsCrossed size={22} color={colors.primary} />
          </IconBox>
          <View className="flex-1">
            <Text weight="bold">Restaurants</Text>
            <Text className="text-xs text-muted">Pre-order for dine-in, pickup or delivery</Text>
          </View>
          <ChevronRight size={18} color={colors.faint} />
        </Card>
        <Card onPress={() => router.push('/tourist/live')} className="mt-3 flex-row items-center gap-4">
          <IconBox>
            <Radar size={22} color={colors.primary} />
          </IconBox>
          <View className="flex-1">
            <Text weight="bold">Live map</Text>
            <Text className="text-xs text-muted">Your driver or rider, right now</Text>
          </View>
          <ChevronRight size={18} color={colors.faint} />
        </Card>
      </View>

      <View className="mt-10">
        <SectionHeader title="Featured Spots" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-6">
          {(spots ?? []).map((s) => (
            <Pressable
              key={s._id}
              onPress={() => router.push({ pathname: '/tourist/book-ride', params: { to: s.slug } })}
              className="h-[280px] w-[240px] overflow-hidden rounded-card border border-line bg-white active:opacity-90">
              <Image source={{ uri: spotPhoto(s.photoKey) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
              <View className="absolute right-3 top-3">
                <RatingPill value={s.rating} glass />
              </View>
              <LinearGradient colors={[...gradients.photoCaption]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16 }}>
                <Text weight="bold" className="text-white">
                  {s.name}
                </Text>
                <Text className="mt-1 text-xs text-white/70">{s.tagline}</Text>
              </LinearGradient>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View className="mt-8 px-6">
        <Card className="flex-row items-center gap-4">
          <IconBox>
            <ShieldCheck size={22} color={colors.primary} />
          </IconBox>
          <View className="flex-1">
            <Text weight="bold" className="text-sm">
              Kadao Verified
            </Text>
            <Text className="text-xs text-muted">Official rates and certified drivers for your safety.</Text>
          </View>
          <ChevronRight size={18} color={colors.faint} />
        </Card>
      </View>
    </Screen>
  );
}
