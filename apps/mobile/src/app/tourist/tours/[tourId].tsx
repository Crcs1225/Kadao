import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router, useLocalSearchParams } from 'expo-router';
import { Clock, Info, MapPin } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Card, Chip, FareBreakdown, Header, Input, Label, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';
import { manilaAt, manilaToday } from '@/lib/time';

/** Tour package detail and booking (D-07). Pickup today now, or tomorrow 9 AM (pilot: next day at most). */
export default function TourDetail() {
  const { tourId } = useLocalSearchParams<{ tourId: Id<'tours'> }>();
  const { tenantSlug, onDate } = useTenant();
  const [when, setWhen] = useState<'now' | 'tomorrow'>('now');
  // The fee shown must be the one the server will charge: settings in force on the pickup day.
  const pickupDay = when === 'now' ? onDate : manilaToday(manilaAt(1, 9));
  const tours = useQuery(api.catalog.tours, { tenantSlug, onDate: pickupDay });
  const book = useMutation(api.tours.book);
  const [pickup, setPickup] = useState('Poblacion TODA Terminal');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const tour = tours?.find((t) => t._id === tourId);

  if (tours === undefined) {
    return (
      <Screen header={<Header title="Tour" />}>
        <ActivityIndicator className="mt-16" color={colors.primary} />
      </Screen>
    );
  }
  if (!tour) {
    return (
      <Screen header={<Header title="Tour" />}>
        <Text className="px-6 text-muted">This tour is not available.</Text>
      </Screen>
    );
  }
  const found = tour;

  async function onBook() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const bookingId = await book({ tourId: found._id, pickup, pickupAt: when === 'now' ? null : manilaAt(1, 9) });
      router.replace({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <Screen
      header={<Header title="Tour" />}
      footer={
        <View className="gap-2">
          {error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button title={`Book · ${pesoExact(found.serviceFee)} service fee`} loading={pending} disabled={!pickup.trim()} onPress={() => void onBook()} />
        </View>
      }>
      <View className="gap-5 px-6">
        <View>
          <Text weight="extrabold" className="text-2xl tracking-tight">
            {found.name}
          </Text>
          <View className="mt-2 flex-row items-center gap-2">
            <Clock size={14} color={colors.muted} />
            <Text className="text-sm text-muted">
              About {found.durationHours} h · back by {found.cutoffTime}
            </Text>
          </View>
        </View>

        <Card className="gap-3">
          <Label>Stops</Label>
          {found.stopNames.map((name, i) => (
            <View key={name} className="flex-row items-center gap-3">
              <View className="h-7 w-7 items-center justify-center rounded-full bg-primary-soft">
                <Text weight="bold" className="text-xs text-primary">
                  {i + 1}
                </Text>
              </View>
              <Text weight="semibold">{name}</Text>
            </View>
          ))}
        </Card>

        <Card className="gap-3">
          <Label>Pickup</Label>
          <Input icon={<MapPin size={18} color={colors.faint} />} value={pickup} onChangeText={setPickup} maxLength={120} placeholder="Where should the driver pick you up?" />
          <View className="flex-row gap-2">
            <Chip label="Now" selected={when === 'now'} onPress={() => setWhen('now')} />
            <Chip label="Tomorrow 9:00 AM" selected={when === 'tomorrow'} onPress={() => setWhen('tomorrow')} />
          </View>
        </Card>

        <Card>
          <FareBreakdown kind="tour" fare={found.price} bookingFee={found.serviceFee} total={found.price + found.serviceFee} note={false} />
          <View className="mt-3 flex-row gap-2 rounded-2xl bg-primary-soft p-3">
            <Info size={16} color={colors.primary} />
            <Text className="flex-1 text-xs text-primary">
              Past {found.cutoffTime}, overtime is {pesoExact(found.overtimePerHour)} per started hour plus {pesoExact(found.returnFee)} return fee, and only if you confirm it in the app.
            </Text>
          </View>
        </Card>
      </View>
    </Screen>
  );
}
