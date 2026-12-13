import { api } from '@kadao/backend/api';
import { isFreshPoint } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Bike, Car, Check, ChefHat, Phone } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, ScrollView, useWindowDimensions } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Avatar, Badge, Button, Card, Chip, EmptyState, Header, Label, Loading, Screen, Text } from '@/components/ui';
import { LiveMap } from '@/features/maps/live-map';
import type { MapPin } from '@/features/maps/map-pin';
import { useT } from '@/lib/i18n';
import { manilaToday } from '@/lib/time';

const KITCHEN: Record<string, string> = { confirmed: 'Accepted', preparing: 'Preparing', cooking: 'Cooking', ready: 'Ready' };
const DELIVERY_STEPS = ['Accepted', 'Preparing', 'On the way', 'Delivered'];
const RIDE_STEPS = ['Finding driver', 'To pickup', 'On trip', 'Arrived'];

type Live = FunctionReturnType<typeof api.live.mine>;
type Activity = {
  id: string;
  kind: 'Ride' | 'Tour' | 'Delivery';
  label: string;
  headline: string;
  detail: string;
  steps: string[];
  step: number;
  pins: MapPin[];
  gpsFresh: boolean;
  etaMinutes: number | null;
  etaTarget: string;
  name: string | null;
  vehicle: string | null;
  plate: string | null;
  phone?: string | null;
  tripCode?: string | null;
  open: () => void;
};

function rideActivity(ride: Live['rides'][number], now: number): Activity {
  const onTrip = ride.status === 'in_progress';
  const driver = isFreshPoint(ride.driver, now) ? ride.driver : null;
  const pins: MapPin[] = [];
  // Once a driver is coming, frame only the current leg, so a far drop-off cannot keep the map zoomed out.
  if (ride.pickup && !onTrip) pins.push({ id: 'pickup', ...ride.pickup, color: colors.primary, title: 'Pickup' });
  if (ride.dropoff && ride.status !== 'accepted') pins.push({ id: 'dropoff', ...ride.dropoff, color: colors.onAccent, title: 'Drop-off' });
  if (driver) pins.push({ id: 'driver', lat: driver.lat, lng: driver.lng, color: colors.success, title: ride.driverName ?? 'Driver' });
  const kind = ride.kind === 'tour' ? 'Tour' : 'Ride';
  return {
    id: ride.bookingId, kind, label: ride.dropoffName ? `${kind} · ${ride.dropoffName}` : kind, headline: ride.headline,
    detail: [ride.pickupName, ride.dropoffName].filter(Boolean).join(' → '),
    steps: RIDE_STEPS, step: onTrip ? 2 : ride.status === 'accepted' ? 1 : 0,
    pins, gpsFresh: !!driver, etaMinutes: driver ? ride.etaMinutes : null, etaTarget: onTrip ? 'drop-off' : 'pickup',
    name: ride.driverName, vehicle: ride.vehicle, plate: ride.plate, tripCode: ride.tripCode,
    open: () => router.navigate({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: ride.bookingId } }),
  };
}

function deliveryActivity(delivery: Live['deliveries'][number], now: number): Activity {
  const rider = isFreshPoint(delivery.rider, now) ? delivery.rider : null;
  const pins: MapPin[] = [];
  if (delivery.pin) pins.push({ id: 'destination', ...delivery.pin, color: colors.primary, title: 'You' });
  if (rider) pins.push({ id: 'rider', lat: rider.lat, lng: rider.lng, color: colors.success, title: delivery.riderName ?? 'Rider' });
  return {
    id: delivery.orderId, kind: 'Delivery', label: `Order ${delivery.code}`,
    headline: 'Your order is on the way', detail: [delivery.restaurant, delivery.address].filter(Boolean).join(' → '),
    steps: DELIVERY_STEPS, step: 2, pins, gpsFresh: !!rider, etaMinutes: rider ? delivery.etaMinutes : null, etaTarget: 'you',
    name: delivery.riderName, vehicle: delivery.vehicle, plate: delivery.plate, phone: delivery.riderPhone,
    open: () => router.navigate({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: delivery.orderId } }),
  };
}

/**
 * Everything happening now. A big map follows one ride or delivery at a time (chips switch between them) and
 * zooms in as the driver or rider nears the stop; a panel shows the approximate time, the steps and who is coming.
 */
export function LiveScreen() {
  const t = useT();
  const { activity: initialActivity } = useLocalSearchParams<{ activity?: string }>();
  const { height, fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  const [selectedId, setSelectedId] = useState<string>();
  // Re-check freshness every 15 s while the page is open, so a stopped phone's last position fades out.
  const [now, setNow] = useState(() => Date.now());
  const latest = useQuery(api.live.mine, focused ? { today: manilaToday(now) } : 'skip');
  // Paused while another screen is on top; coming back shows the last view instead of a spinner.
  const [kept, setKept] = useState(latest);
  if (latest !== undefined && latest !== kept) setKept(latest);
  const live = latest ?? kept;
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []));
  if (live === undefined) return <Screen header={<Header title={t('Live map')} />}><Loading /></Screen>;

  const activities = [
    ...live.deliveries.map((delivery) => deliveryActivity(delivery, now)),
    ...live.rides.map((ride) => rideActivity(ride, now)),
  ];
  const activity = activities.find((entry) => entry.id === (selectedId ?? initialActivity)) ?? activities[0];
  const mapHeight = Math.max(300, Math.min(560, Math.round(height * 0.5)));

  return (
    <Screen header={<Header title={t('Live map')} />}>
      <Box className="gap-4 px-4">
        {activities.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-1 py-1">
            {activities.map((entry) => <Chip key={entry.id} label={entry.label} selected={entry.id === activity?.id} onPress={() => setSelectedId(entry.id)} />)}
          </ScrollView>
        ) : null}
        {activity ? (
          <>
            <Box>
              {/* A new key per activity: the camera frames the newly picked trip from scratch. */}
              <LiveMap key={activity.id} pins={activity.pins.map((pin) => ({ ...pin, title: t(pin.title) }))} fitAll height={mapHeight} />
              <Box pointerEvents="none" className="absolute left-3 top-3 rounded-full bg-white px-3 py-2">
                <Box className="flex-row items-center gap-2">
                  <Box className={activity.gpsFresh ? 'h-2 w-2 rounded-full bg-success' : 'h-2 w-2 rounded-full bg-warning'} />
                  <Text weight="bold" className="text-xs">{activity.gpsFresh ? t('Live location') : t('Awaiting GPS')}</Text>
                </Box>
              </Box>
            </Box>
            <TrackingPanel activity={activity} showSteps={fontScale <= 1.35} />
          </>
        ) : live.kitchen.length === 0 ? (
          <EmptyState title={t('Nothing happening right now')} body={t('Active rides and food deliveries show here live.')} />
        ) : null}
        {live.kitchen.length ? <Label>{t('In the kitchen')}</Label> : null}
        {live.kitchen.map((k) => (
          <Card key={k.orderId} onPress={() => router.push({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: k.orderId } })} className="flex-row items-center gap-3">
            <Box className="h-10 w-10 items-center justify-center rounded-xl bg-pink">
              <ChefHat size={20} color={colors.ink} />
            </Box>
            <Box className="flex-1">
              <Text weight="bold">{k.restaurant}</Text>
              <Text className="text-xs text-muted">{t('Order {code}', { code: k.code })} · {k.time}</Text>
            </Box>
            <Badge label={t(KITCHEN[k.status] ?? k.status)} tone={k.status === 'ready' ? 'success' : 'primary'} />
          </Card>
        ))}
      </Box>
    </Screen>
  );
}

function TrackingPanel({ activity, showSteps }: { activity: Activity; showSteps: boolean }) {
  const t = useT();
  const isDelivery = activity.kind === 'Delivery';
  const VehicleIcon = isDelivery ? Bike : Car;
  const who = activity.name ?? (isDelivery ? t('Rider') : t('Driver'));
  return (
    <Card className="gap-4">
      <Box className="gap-1">
        <Box className="flex-row flex-wrap items-center gap-2">
          <Badge label={t(activity.kind)} />
          <Text weight="semibold" className="flex-1 text-sm text-muted">{t(activity.headline)}</Text>
        </Box>
        {activity.etaMinutes != null ? (
          <Text weight="extrabold" className="text-2xl" accessibilityLiveRegion="polite">
            {t(activity.etaTarget === 'pickup' ? 'About {min} min to pickup' : activity.etaTarget === 'drop-off' ? 'About {min} min to drop-off' : 'About {min} min to you', { min: activity.etaMinutes })}
          </Text>
        ) : null}
        <Text className="text-sm text-muted">{activity.detail}</Text>
        {!activity.gpsFresh && activity.step > 0 ? <Text className="text-xs text-muted">{isDelivery ? t('Waiting for the rider to share their location.') : t('Waiting for the driver to share their location.')}</Text> : null}
      </Box>
      {showSteps ? (
        <Box className="flex-row" accessibilityLabel={t('Step {n} of {total}: {step}', { n: activity.step + 1, total: activity.steps.length, step: t(activity.steps[activity.step]!) })}>
          {activity.steps.map((step, i) => (
            <Box className="flex-1 items-center gap-1" key={step}>
              <Box className="w-full flex-row items-center">
                <Box className={i === 0 ? 'h-0.5 flex-1' : i <= activity.step ? 'h-0.5 flex-1 bg-primary' : 'h-0.5 flex-1 bg-line'} />
                <Box className={i <= activity.step ? 'h-6 w-6 items-center justify-center rounded-full bg-primary' : 'h-6 w-6 items-center justify-center rounded-full bg-cream'}>
                  {i < activity.step ? <Check size={13} color={colors.white} /> : i === activity.step ? <VehicleIcon size={13} color={colors.white} /> : <Box className="h-1.5 w-1.5 rounded-full bg-faint" />}
                </Box>
                <Box className={i === activity.steps.length - 1 ? 'h-0.5 flex-1' : i < activity.step ? 'h-0.5 flex-1 bg-primary' : 'h-0.5 flex-1 bg-line'} />
              </Box>
              <Text weight={i === activity.step ? 'bold' : 'medium'} className={i <= activity.step ? 'text-center text-[11px]' : 'text-center text-[11px] text-muted'}>{t(step)}</Text>
            </Box>
          ))}
        </Box>
      ) : null}
      {activity.name || activity.plate || activity.phone ? (
        <Box className="flex-row items-center gap-3 rounded-2xl bg-cream p-3">
          <Avatar name={who} size={42} />
          <Box className="min-w-0 flex-1 gap-1">
            <Text weight="bold">{who}</Text>
            {activity.vehicle || activity.plate ? <Text className="text-xs text-muted">{[activity.vehicle, activity.plate].filter(Boolean).join(' · ')}</Text> : null}
          </Box>
          {activity.phone ? (
            <Button title={t('Call')} accessibilityLabel={isDelivery ? t('Call the rider') : t('Call the driver')} variant="outline" className="min-h-11 px-3"
              icon={<Phone size={16} color={colors.primary} />} onPress={() => void Linking.openURL(`tel:${activity.phone}`)} />
          ) : null}
        </Box>
      ) : null}
      <Box className="flex-row flex-wrap items-center justify-between gap-1">
        {activity.tripCode ? <Text weight="bold" className="text-sm text-primary">{t('Trip code {code}', { code: activity.tripCode })}</Text> : null}
        <Button title={isDelivery ? t('Order details') : t('Trip details')} variant="ghost" className="ml-auto min-h-11 px-3"
          icon={<VehicleIcon size={16} color={colors.primary} />} onPress={activity.open} />
      </Box>
    </Card>
  );
}
