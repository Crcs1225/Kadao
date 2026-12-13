import { api } from '@kadao/backend/api';
import { TRIP_LABEL } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { ChevronRight, Clock, MapPin, UserCheck } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, Card, Header, Loading, Screen, Text } from '@/components/ui';
import { useTenant } from '@/lib/session';

/**
 * Suggested routes (decided 2026-12-11): Kadao's old tour packages, booked as a half-day or whole-day private ride.
 * The price is the day ride's; the driver gets the route's stops.
 */
export function ToursScreen() {
  const { tenantSlug } = useTenant();
  const routes = useQuery(api.catalog.tours, { tenantSlug });

  return (
    <Screen header={<Header title="Tours" />}>
      <Box className="gap-4 px-6">
        <Card onPress={() => router.push('/tourist/guides')} className="flex-row items-center gap-4">
          <UserCheck size={22} color={colors.primary} />
          <Box className="flex-1">
            <Text weight="bold">Local guides</Text>
            <Text className="text-xs text-muted">LGU-certified guides, photographer add-on. Cash on the day.</Text>
          </Box>
          <ChevronRight size={18} color={colors.faint} />
        </Card>
        <Text className="text-sm text-muted">Suggested routes for a tricycle by the half or whole day. You pay the day ride online; your driver follows the stops.</Text>
        {routes === undefined ? <Loading /> : null}
        {routes?.length === 0 ? <Text className="text-sm text-muted">No suggested routes right now.</Text> : null}
        {(routes ?? []).map((r) => (
          <Card key={r._id} onPress={() => router.push({ pathname: '/tourist/tours/[tourId]', params: { tourId: r._id } })} className="gap-3">
            <Box className="flex-row items-start justify-between gap-3">
              <Text weight="bold" className="flex-1 text-base">{r.name}</Text>
              {r.tag ? <Badge label={r.tag} /> : null}
            </Box>
            <Box className="flex-row items-center gap-2">
              <Clock size={14} color={colors.muted} />
              <Text className="text-xs text-muted">About {r.durationHours} h · {TRIP_LABEL[r.trip]} ride</Text>
            </Box>
            <Box className="flex-row items-start gap-2">
              <MapPin size={14} color={colors.muted} />
              <Text className="flex-1 text-xs text-muted">{r.stopNames.join(' → ')}</Text>
            </Box>
            <Button title={`Book a ${TRIP_LABEL[r.trip].toLowerCase()} ride`} onPress={() => router.push({ pathname: '/tourist/book-ride', params: { trip: r.trip, route: r._id } })} />
          </Card>
        ))}
      </Box>
    </Screen>
  );
}
