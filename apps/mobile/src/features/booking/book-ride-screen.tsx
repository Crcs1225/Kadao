import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Car, CircleDot, MapPin, Palmtree } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Badge, Button, Card, Chip, Header, Input, Label, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { errorMessage, pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';
import { manilaAt, manilaToday } from '@/lib/time';

import { FareBreakdown } from './fare-breakdown';

/** Draft 02 — Ride Booking. Dropoff is a fare-table destination; pickup is free text (terminal by default). */
/** `to`: a destination preselected from a deep link or the home screen. */
export function BookRideScreen({ to: preselected }: { to?: string }) {
  const { tenantSlug, onDate } = useTenant();
  const [pickupInput, setPickupInput] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(preselected ?? null);
  const [when, setWhen] = useState<'now' | 'tomorrow'>('now');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pickupAt = when === 'now' ? null : manilaAt(1, 9);
  const pickupDate = pickupAt === null ? onDate : manilaToday(pickupAt);
  const catalog = useQuery(api.catalog.destinations, { tenantSlug, onDate: pickupDate });
  const pickup = pickupInput ?? catalog?.terminalName ?? '';
  // Only quote destinations that exist on the fare table (a stale ?to= link must not crash the screen).
  const validTo = to && catalog?.destinations.some((d) => d.slug === to) ? to : null;
  const quote = useQuery(api.catalog.rideQuote, validTo ? { tenantSlug, onDate: pickupDate, destinationSlug: validTo } : 'skip');
  const createRide = useKeyedMutation(api.bookings.createRide);
  const inFlight = useRef(false);

  async function book() {
    if (!validTo || !pickup.trim() || inFlight.current) return;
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
      header={<Header title="Book Your Ride" />}
      footer={
        <View className="gap-2">
          {error ? <Text className="text-sm text-danger">{error}</Text> : null}
          <Button title={quote ? `Book Now · ${pesoExact(quote.total)}` : 'Choose a destination'} disabled={!quote || !pickup.trim()} loading={submitting} onPress={() => void book()} />
        </View>
      }>
      <View className="gap-6 px-6">
        <Card className="gap-3">
          <Input icon={<CircleDot size={18} color={colors.primary} />} value={pickup} onChangeText={setPickupInput} placeholder="Pickup location" />
          <View className="flex-row items-center gap-3 rounded-field bg-cream px-4 py-4">
            <MapPin size={18} color={colors.danger} />
            <Text weight={validTo ? 'semibold' : 'regular'} className={cn('flex-1 text-base', !validTo && 'text-faint')}>
              {catalog?.destinations.find((d) => d.slug === validTo)?.name ?? 'Where to? Pick below'}
            </Text>
          </View>
        </Card>

        <View>
          <Label className="mb-3">Trip Type</Label>
          <View className="flex-row gap-3">
            <TripType icon={<Car size={22} color={colors.primary} />} title="Standard" hint="Point to point" selected />
            <TripType icon={<Palmtree size={22} color={colors.faint} />} title="Tour" hint="Multi-stop" badge="Week 3" />
          </View>
        </View>

        <View>
          <Label className="mb-3">Pickup time</Label>
          <View className="flex-row gap-2">
            <Chip label="Now" selected={when === 'now'} onPress={() => setWhen('now')} />
            <Chip label="Tomorrow 9:00 AM" selected={when === 'tomorrow'} onPress={() => setWhen('tomorrow')} />
          </View>
        </View>

        <View>
          <Label className="mb-3">Destination · TODA fare table v{catalog?.fareTableVersion ?? '–'}</Label>
          {!catalog ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <View className="gap-2">
              {catalog.destinations.map((d) => (
                <Pressable
                  key={d.slug}
                  onPress={() => setTo(d.slug)}
                  accessibilityState={{ selected: validTo === d.slug }}
                  className={cn('min-h-14 flex-row items-center justify-between rounded-input border px-4 py-3', validTo === d.slug ? 'border-primary bg-primary-soft' : 'border-line bg-white')}>
                  <Text weight="semibold">{d.name}</Text>
                  <Text weight="bold" className="text-primary">
                    {pesoExact(d.fare)}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {quote ? (
          <Card>
            <Label className="mb-2">Estimated Fare</Label>
            <FareBreakdown fare={quote.fare} bookingFee={quote.bookingFee} total={quote.total} />
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

function TripType({ icon, title, hint, selected, badge }: { icon: React.ReactNode; title: string; hint: string; selected?: boolean; badge?: string }) {
  return (
    <View className={cn('flex-1 gap-2 rounded-card border p-4', selected ? 'border-primary bg-primary-soft' : 'border-line bg-white opacity-60')}>
      <View className="flex-row items-center justify-between">
        {icon}
        {badge ? <Badge label={badge} tone="neutral" /> : null}
      </View>
      <Text weight="bold">{title}</Text>
      <Text className="text-xs text-muted">{hint}</Text>
    </View>
  );
}
