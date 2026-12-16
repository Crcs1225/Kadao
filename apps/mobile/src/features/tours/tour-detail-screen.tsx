import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { TRIP_LABEL } from '@kadao/core';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Car, Clock, Info, MapPin, Route, Ship } from 'lucide-react-native';
import { View } from 'react-native';

import { FavoriteButton } from '@/components/favorite-button';
import { Badge, Button, DetailScreen, EmptyState, GlassPill, Header, Icon, LoadingState, Screen, SectionCard, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';

/** A suggested route (decided 2026-12-11): its stops, and booking it as a half-day or whole-day ride. */
export function TourDetailScreen({ tourId }: { tourId: Id<'tours'> }) {
  const { tenantSlug } = useTenant();
  const routes = useQuery(api.catalog.tours, { tenantSlug });
  const route = routes?.find((r) => r._id === tourId);

  if (routes === undefined) {
    return (
      <Screen header={<Header title="Suggested route" />}>
        <LoadingState label="Loading the route…" />
      </Screen>
    );
  }
  if (!route) {
    return (
      <Screen header={<Header title="Suggested route" />}>
        <EmptyState Icon={Route} title="This route is not available" body="Pick another route from the list." />
      </Screen>
    );
  }
  const trip = TRIP_LABEL[route.trip].toLowerCase();

  return (
    <DetailScreen
      footer={
        <View className="gap-2">
          {route.boat ? (
            <Button
              title={`Book a boat trip · ${pesoExact(route.boat.fare)}`}
              icon={<Icon as={Ship} size="md" className="text-white" />}
              onPress={() => router.push({ pathname: '/tourist/book-ride', params: { trip: route.trip, route: route._id, vehicle: 'boat' } })}
            />
          ) : null}
          <Button
            title={`Book a ${trip} ride`}
            variant={route.boat ? 'outline' : 'primary'}
            onPress={() => router.push({ pathname: '/tourist/book-ride', params: { trip: route.trip, route: route._id } })}
          />
        </View>
      }
      hero={{
        Icon: Route,
        eyebrow: 'Suggested route',
        title: route.name,
        right: <FavoriteButton kind="tour" targetId={route._id} label={route.name} />,
        chips: (
          <>
            <GlassPill>
              <Icon as={Clock} size="xs" className="text-primary" />
              <Text weight="bold" className="text-xs">{`About ${route.durationHours} h`}</Text>
            </GlassPill>
            <GlassPill>
              <Icon as={Car} size="xs" className="text-primary" />
              <Text weight="bold" className="text-xs">{`Fits a ${trip} ride`}</Text>
            </GlassPill>
            {route.tag ? <Badge label={route.tag} /> : null}
          </>
        ),
      }}>
      <View className="gap-5 px-6 pt-3">
        <SectionCard Icon={MapPin} title="Stops" hint={`${route.stopNames.length} places`} index={1}>
          <View>
            {route.stopNames.map((name, i) => (
              <View key={`${i}-${name}`} className="flex-row gap-3">
                <View className="items-center">
                  <View className="h-8 w-8 items-center justify-center rounded-full bg-primary">
                    <Text weight="bold" className="text-xs text-white">
                      {i + 1}
                    </Text>
                  </View>
                  {i < route.stopNames.length - 1 ? <View className="w-0.5 flex-1 bg-primary-soft" style={{ minHeight: 16 }} /> : null}
                </View>
                <Text weight="semibold" className="flex-1 pb-4 pt-1.5">
                  {name}
                </Text>
              </View>
            ))}
          </View>
        </SectionCard>

        <SectionCard Icon={Info} title="How it works" tone="accent" index={2}>
          <Text className="text-sm text-muted">
            {"You pay the day ride online before it starts. Your driver gets these stops; you can change them together on the day, within the ride's hours."}
          </Text>
        </SectionCard>
      </View>
    </DetailScreen>
  );
}
