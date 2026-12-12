import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Clock, MapPin, Navigation, Receipt, Route } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  DetailScreen,
  EmptyState,
  GlassPill,
  Header,
  Icon,
  InfoNote,
  Input,
  LoadingState,
  Screen,
  SectionCard,
  Text,
} from '@/components/ui';
import { FareBreakdown } from '@/features/booking/fare-breakdown';
import { PickupSchedule, usePickupSchedule } from '@/features/booking/pickup-schedule';
import { errorMessage, pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';
import { manilaPickupAt } from '@/lib/time';

/** Tour package detail and booking (D-07). */
export function TourDetailScreen({ tourId }: { tourId: Id<'tours'> }) {
  const { tenantSlug } = useTenant();
  const schedule = usePickupSchedule();
  // The fee shown must be the one the server will charge: settings in force on the pickup day.
  const pickupDay = schedule.quoteDay;
  const tours = useQuery(api.catalog.tours, { tenantSlug, onDate: pickupDay });
  const book = useMutation(api.tours.book);
  const [pickup, setPickup] = useState('Poblacion Terminal');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const tour = tours?.find((t) => t._id === tourId);

  if (tours === undefined) {
    return (
      <Screen header={<Header title="Tour" />}>
        <LoadingState label="Loading the tour…" />
      </Screen>
    );
  }
  if (!tour) {
    return (
      <Screen header={<Header title="Tour" />}>
        <EmptyState Icon={Route} title="This tour is not available" body="Pick another package from the list." />
      </Screen>
    );
  }
  const found = tour;

  async function onBook() {
    if (inFlight.current) return;
    const pickupAt = schedule.day ? manilaPickupAt(schedule.day, schedule.time) : null;
    if (schedule.day && pickupAt === null) {
      setError('Choose a future pickup time today or tomorrow.');
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const bookingId = await book({ tourId: found._id, pickup, pickupAt });
      router.replace({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <DetailScreen
      footer={
        <View className="gap-2">
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <Button title={schedule.valid ? `${schedule.day ? 'Schedule tour' : 'Book'} · ${pesoExact(found.serviceFee)} service fee` : 'Choose a pickup time'}
            loading={pending} disabled={!pickup.trim() || !schedule.valid} onPress={() => void onBook()} />
        </View>
      }
      hero={{
        Icon: Route,
        eyebrow: 'Tour package',
        title: found.name,
        chips: (
          <>
            <GlassPill>
              <Icon as={Clock} size="xs" className="text-primary" />
              <Text weight="bold" className="text-xs">{`About ${found.durationHours} h`}</Text>
            </GlassPill>
            <GlassPill>
              <Text weight="bold" className="text-xs">{`Back by ${found.cutoffTime}`}</Text>
            </GlassPill>
            {found.tag ? <Badge label={found.tag} /> : null}
          </>
        ),
      }}>
      <View className="gap-5 px-6 pt-3">
        <SectionCard Icon={MapPin} title="Stops" hint={`${found.stopNames.length} places`} index={1}>
          <View>
            {found.stopNames.map((name, i) => (
              <View key={name} className="flex-row gap-3">
                <View className="items-center">
                  <View className="h-8 w-8 items-center justify-center rounded-full bg-primary">
                    <Text weight="bold" className="text-xs text-white">
                      {i + 1}
                    </Text>
                  </View>
                  {i < found.stopNames.length - 1 ? <View className="w-0.5 flex-1 bg-primary-soft" style={{ minHeight: 16 }} /> : null}
                </View>
                <Text weight="semibold" className="flex-1 pb-4 pt-1.5">
                  {name}
                </Text>
              </View>
            ))}
          </View>
        </SectionCard>

        <SectionCard Icon={Navigation} title="Pickup" tone="accent" index={2}>
          <Input
            value={pickup}
            onChangeText={setPickup}
            maxLength={120}
            placeholder="Where should the driver pick you up?"
            accessibilityLabel="Pickup location"
          />
          <PickupSchedule schedule={schedule} onChange={() => setError(null)} />
        </SectionCard>

        <SectionCard Icon={Receipt} title="Price" tone="success" index={3}>
          <FareBreakdown kind="tour" fare={found.price} bookingFee={found.serviceFee} total={found.price + found.serviceFee} note={false} />
          <InfoNote>
            {`Past ${found.cutoffTime}, overtime is ${pesoExact(found.overtimePerHour)} per started hour plus ${pesoExact(found.returnFee)} return fee, and only if you confirm it in the app.`}
          </InfoNote>
        </SectionCard>
      </View>
    </DetailScreen>
  );
}
