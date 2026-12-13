import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { TRIP_LABEL } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Clock } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Button, Card, Header, Label, Loading, Screen, Text } from '@/components/ui';
import { useTenant } from '@/lib/session';

/** A suggested route (decided 2026-12-11): its stops, and booking it as a half-day or whole-day ride. */
export function TourDetailScreen({ tourId }: { tourId: Id<'tours'> }) {
  const { tenantSlug } = useTenant();
  const routes = useQuery(api.catalog.tours, { tenantSlug });
  const route = routes?.find((r) => r._id === tourId);

  if (routes === undefined) return <Screen header={<Header title="Suggested route" />}><Loading /></Screen>;
  if (!route) return <Screen header={<Header title="Suggested route" />}><Text className="px-6 text-muted">This route is not available.</Text></Screen>;

  return (
    <Screen
      header={<Header title="Suggested route" />}
      footer={<Button title={`Book a ${TRIP_LABEL[route.trip].toLowerCase()} ride`} onPress={() => router.push({ pathname: '/tourist/book-ride', params: { trip: route.trip, route: route._id } })} />}>
      <Box className="gap-5 px-6">
        <Box>
          <Text weight="extrabold" className="text-2xl tracking-tight">{route.name}</Text>
          <Box className="mt-2 flex-row items-center gap-2">
            <Clock size={14} color={colors.muted} />
            <Text className="text-sm text-muted">About {route.durationHours} h · fits a {TRIP_LABEL[route.trip].toLowerCase()} ride</Text>
          </Box>
        </Box>
        <Card className="gap-3">
          <Label>Stops</Label>
          {route.stopNames.map((name, i) => (
            <Box key={`${i}-${name}`} className="flex-row items-center gap-3">
              <Box className="h-7 w-7 items-center justify-center rounded-full bg-primary-soft">
                <Text weight="bold" className="text-xs text-primary">{i + 1}</Text>
              </Box>
              <Text weight="semibold">{name}</Text>
            </Box>
          ))}
        </Card>
        <Text className="text-xs text-muted">{"You pay the day ride online before it starts. Your driver gets these stops; you can change them together on the day, within the ride's hours."}</Text>
      </Box>
    </Screen>
  );
}
