import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { ChevronRight, Clock, MapPin, UserCheck } from 'lucide-react-native';
import { View } from 'react-native';

import { Badge, Card, Header, InfoNote, ListSkeleton, Screen, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';

/** Draft 10 — Tour Packages (D-07). Fixed TODA packages; price is cash to the driver. */
export function ToursScreen() {
  const { tenantSlug, onDate } = useTenant();
  const tours = useQuery(api.catalog.tours, { tenantSlug, onDate });

  return (
    <Screen header={<Header title="Tour Packages" />}>
      <View className="gap-4 px-6">
        <Card onPress={() => router.push('/tourist/guides')} className="flex-row items-center gap-4 border-accent bg-accent/30">
          <View className="h-12 w-12 items-center justify-center rounded-input bg-white">
            <UserCheck size={22} color={colors.primary} />
          </View>
          <View className="flex-1">
            <Text weight="bold">Local guides</Text>
            <Text className="text-xs text-muted">LGU-certified guides, photographer add-on. Cash on the day.</Text>
          </View>
          <ChevronRight size={18} color={colors.faint} />
        </Card>
        <InfoNote>Fixed routes. The package price is paid in cash to your driver; only the service fee is paid online.</InfoNote>
        {tours === undefined ? <ListSkeleton /> : null}
        {(tours ?? []).map((t, i) => (
          <Card key={t._id} index={i} onPress={() => router.push({ pathname: '/tourist/tours/[tourId]', params: { tourId: t._id } })} className="gap-3">
            <View className="flex-row items-start justify-between gap-3">
              <Text weight="bold" className="flex-1 text-base">
                {t.name}
              </Text>
              {t.tag ? <Badge label={t.tag} /> : null}
            </View>
            <View className="flex-row items-center gap-2">
              <Clock size={14} color={colors.muted} />
              <Text className="text-xs text-muted">
                About {t.durationHours} h · back by {t.cutoffTime}
              </Text>
            </View>
            <View className="flex-row items-start gap-2">
              <MapPin size={14} color={colors.muted} />
              <Text className="flex-1 text-xs text-muted">{t.stopNames.join(' → ')}</Text>
            </View>
            <View className="flex-row items-end justify-between">
              <Text className="text-xs text-faint">+ {pesoExact(t.serviceFee)} service fee online</Text>
              <Text weight="extrabold" className="text-xl text-primary">
                {pesoExact(t.price)}
              </Text>
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
