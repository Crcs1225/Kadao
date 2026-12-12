import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Car, CircleDot, Clock, MapPin, Navigation, Palmtree, Receipt } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  enterStep,
  GlassCard,
  Header,
  Icon,
  InfoNote,
  Input,
  ListSkeleton,
  MotionView,
  OptionRow,
  Screen,
  SectionCard,
  Text,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { useTenant } from '@/lib/session';
import { manilaPickupAt } from '@/lib/time';

import { FareBreakdown } from './fare-breakdown';
import { PickupSchedule, usePickupSchedule } from './pickup-schedule';

const DEFAULT_PICKUP = 'Poblacion TODA Terminal';

/** Draft 02 — Ride Booking. Dropoff is a fare-table destination; pickup is free text (terminal by default). */
/** `to`: a destination preselected from a deep link or the home screen. */
export function BookRideScreen({ to: preselected }: { to?: string }) {
  const { tenantSlug } = useTenant();
  const [pickup, setPickup] = useState(DEFAULT_PICKUP);
  const [to, setTo] = useState<string | null>(preselected ?? null);
  const schedule = usePickupSchedule();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pickupDate = schedule.quoteDay;
  const catalog = useQuery(api.catalog.destinations, { tenantSlug, onDate: pickupDate });
  // Only quote destinations that exist on the fare table (a stale ?to= link must not crash the screen).
  const validTo = to && catalog?.destinations.some((d) => d.slug === to) ? to : null;
  const quote = useQuery(api.catalog.rideQuote, validTo ? { tenantSlug, onDate: pickupDate, destinationSlug: validTo } : 'skip');
  const createRide = useKeyedMutation(api.bookings.createRide);
  const inFlight = useRef(false);
  const destinationName = catalog?.destinations.find((d) => d.slug === validTo)?.name;

  async function book() {
    if (!validTo || inFlight.current) return;
    const pickupAt = schedule.day ? manilaPickupAt(schedule.day, schedule.time) : null;
    if (schedule.day && pickupAt === null) {
      setError('Choose a future pickup time today or tomorrow.');
      return;
    }
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const bookingId = await createRide({ destinationSlug: validTo, pickup, pickupAt });
      router.push({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Screen
      header={<Header title="Book a ride" />}
      footer={
        <View className="gap-2">
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <Button
            title={!schedule.valid ? 'Choose a pickup time' : quote
              ? `${schedule.day ? 'Schedule ride' : 'Book now'} · ${pesoExact(quote.total)}` : 'Choose a destination'}
            disabled={!quote || !schedule.valid}
            loading={submitting}
            onPress={() => void book()}
          />
        </View>
      }>
      <View className="gap-5 px-6">
        {/* Route card: pickup → destination, joined by a dotted line. */}
        <MotionView entering={enterStep(0)}>
          <Card className="gap-0 p-4">
            <View className="flex-row items-center gap-3">
              <View className="w-8 items-center">
                <Icon as={CircleDot} size="lg" className="text-primary" />
              </View>
              <View className="flex-1">
                <Input value={pickup} onChangeText={setPickup} placeholder="Pickup location" accessibilityLabel="Pickup location" className="min-h-12" />
              </View>
            </View>
            <View className="ml-[15px] h-4 w-0.5 border-l-2 border-dashed border-line" />
            <View className="flex-row items-center gap-3">
              <View className="w-8 items-center">
                <Icon as={MapPin} size="lg" className="text-danger" />
              </View>
              <View className="min-h-12 flex-1 justify-center rounded-field bg-cream px-4">
                <Text weight={validTo ? 'bold' : 'regular'} className={cn('text-base', !validTo && 'text-faint')} numberOfLines={1}>
                  {destinationName ?? 'Where to? Pick below'}
                </Text>
              </View>
            </View>
          </Card>
        </MotionView>

        <MotionView entering={enterStep(1)} className="flex-row gap-3">
          <TripType Glyph={Car} title="Standard" hint="Point to point" selected />
          <TripType Glyph={Palmtree} title="Tour" hint="Multi-stop" badge="Soon" />
        </MotionView>

        <SectionCard Icon={Clock} title="Pickup time" index={2}>
          <PickupSchedule schedule={schedule} onChange={() => setError(null)} />
        </SectionCard>

        <SectionCard Icon={Navigation} title="Destination" hint={catalog ? `Fare table v${catalog.fareTableVersion}` : undefined} index={3}>
          {!catalog ? (
            <ListSkeleton count={2} />
          ) : (
            <View className="gap-2">
              {catalog.destinations.map((d) => (
                <OptionRow
                  key={d.slug}
                  title={d.name}
                  selected={validTo === d.slug}
                  onPress={() => setTo(d.slug)}
                  trailing={
                    <Text weight="extrabold" className="text-primary">
                      {pesoExact(d.fare)}
                    </Text>
                  }
                />
              ))}
            </View>
          )}
        </SectionCard>

        {quote ? (
          <SectionCard Icon={Receipt} title="Estimated fare" tone="success">
            <FareBreakdown fare={quote.fare} bookingFee={quote.bookingFee} total={quote.total} />
          </SectionCard>
        ) : null}
      </View>
    </Screen>
  );
}

function TripType({ Glyph, title, hint, selected, badge }: { Glyph: typeof Car; title: string; hint: string; selected?: boolean; badge?: string }) {
  return (
    <GlassCard className={cn('flex-1 rounded-card', selected ? 'border-primary' : 'opacity-60')}>
      <View className={cn('gap-2 p-4', selected && 'bg-primary-soft/70')}>
        <View className="flex-row items-center justify-between">
          <View className={cn('h-10 w-10 items-center justify-center rounded-input', selected ? 'bg-primary' : 'bg-white')}>
            <Icon as={Glyph} size="lg" className={selected ? 'text-white' : 'text-faint'} />
          </View>
          {badge ? <Badge label={badge} tone="neutral" /> : null}
        </View>
        <Text weight="bold">{title}</Text>
        <Text className="text-xs text-muted">{hint}</Text>
      </View>
    </GlassCard>
  );
}
