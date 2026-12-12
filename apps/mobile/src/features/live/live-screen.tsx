import { api } from '@kadao/backend/api';
import { isFreshPoint } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Bike, Car, Check, ChefHat, Phone } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, useWindowDimensions, View } from 'react-native';

import { Avatar, Badge, Button, Card, Chip, EmptyState, Header, Screen, Text } from '@/components/ui';
import { manilaToday } from '@/lib/time';

import type { MapPoint } from './live-map-data';
import { LiveMapView } from './live-map-view';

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
  points: MapPoint[];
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
  const points: MapPoint[] = [];
  // Once assigned, follow the current leg so a distant stop cannot keep the camera zoomed out.
  if (ride.pickup && !onTrip) points.push({ id: 'pickup', ...ride.pickup, color: colors.primary, label: 'Pickup' });
  if (ride.dropoff && ride.status !== 'accepted') points.push({ id: 'dropoff', ...ride.dropoff, color: colors.primary, label: 'Drop-off' });
  if (driver) points.push({ id: 'driver', ...driver, color: colors.success, label: ride.driverName ?? 'Driver' });
  const kind = ride.kind === 'tour' ? 'Tour' : 'Ride';
  return {
    id: ride.bookingId, kind, label: ride.dropoffName ? kind + ' · ' + ride.dropoffName : kind, headline: ride.headline,
    detail: [ride.pickupName, ride.dropoffName].filter(Boolean).join(' → '),
    steps: RIDE_STEPS, step: onTrip ? 2 : ride.status === 'accepted' ? 1 : 0,
    points, gpsFresh: !!driver, etaMinutes: driver ? ride.etaMinutes : null, etaTarget: onTrip ? 'drop-off' : 'pickup',
    name: ride.driverName, vehicle: ride.vehicle, plate: ride.plate, tripCode: ride.tripCode,
    open: () => router.navigate({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: ride.bookingId } }),
  };
}

function deliveryActivity(delivery: Live['deliveries'][number], now: number): Activity {
  const rider = isFreshPoint(delivery.rider, now) ? delivery.rider : null;
  const points: MapPoint[] = [];
  if (delivery.pin) points.push({ id: 'destination', ...delivery.pin, color: colors.primary, label: 'Delivery address' });
  if (rider) points.push({ id: 'rider', ...rider, color: colors.success, label: delivery.riderName ?? 'Rider' });
  return {
    id: delivery.orderId, kind: 'Delivery', label: 'Order ' + delivery.code,
    headline: 'Your order is on the way', detail: [delivery.restaurant, delivery.address].filter(Boolean).join(' → '),
    steps: DELIVERY_STEPS, step: 2, points, gpsFresh: !!rider, etaMinutes: rider ? delivery.etaMinutes : null, etaTarget: 'delivery',
    name: delivery.riderName, vehicle: delivery.vehicle, plate: delivery.plate, phone: delivery.riderPhone,
    open: () => router.navigate({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: delivery.orderId } }),
  };
}

export function LiveScreen() {
  const { activity: initialActivity } = useLocalSearchParams<{ activity?: string }>();
  const { height, fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  const [selectedId, setSelectedId] = useState<string>();
  const [now, setNow] = useState(Date.now);
  const live = useQuery(api.live.mine, focused ? { today: manilaToday(now) } : 'skip');
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []));
  if (!live) return (
    <Screen header={<Header title="Live map" />}>
      <ActivityIndicator accessibilityLabel="Finding your active trips" className="mt-10" color={colors.primary} />
    </Screen>
  );

  const activities = [
    ...live.deliveries.map((delivery) => deliveryActivity(delivery, now)),
    ...live.rides.map((ride) => rideActivity(ride, now)),
  ];
  const requestedId = selectedId ?? initialActivity;
  const activity = activities.find((entry) => entry.id === requestedId) ?? activities[0];
  const mapHeight = Math.max(320, Math.min(600, Math.round(height * 0.53)));

  return (
    <Screen header={<Header title="Live map" />}>
      <View className="gap-4 px-4">
        {activities.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-1 py-1">
            {activities.map((entry) => <Chip key={entry.id} label={entry.label} selected={entry.id === activity?.id} onPress={() => setSelectedId(entry.id)} />)}
          </ScrollView>
        ) : null}
        {activity ? (
          <>
            <View className="overflow-hidden rounded-card-lg border border-line bg-white shadow-soft">
              <LiveMapView points={activity.points} height={mapHeight} />
              <View pointerEvents="none" className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-2 shadow-soft">
                <View className="flex-row items-center gap-2">
                  <View className={activity.gpsFresh ? 'h-2 w-2 rounded-full bg-success' : 'h-2 w-2 rounded-full bg-warning'} />
                  <Text weight="bold" className="text-xs">{activity.gpsFresh ? 'Live location' : 'Awaiting GPS'}</Text>
                </View>
              </View>
            </View>
            <TrackingPanel activity={activity} showSteps={fontScale <= 1.35} />
          </>
        ) : live.kitchen.length === 0 ? (
          <EmptyState title="Nothing happening right now" body="Active rides and food deliveries will appear here." />
        ) : null}
        {live.kitchen.length ? (
          <Text weight="bold" className="px-1 text-xs uppercase tracking-wider text-muted">
            In the kitchen
          </Text>
        ) : null}
        {live.kitchen.map((k) => (
          <Card
            key={k.orderId}
            onPress={() => router.push({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: k.orderId } })}
            className="flex-row items-center justify-between">
            <View className="mr-3 h-10 w-10 items-center justify-center rounded-input bg-pink">
              <ChefHat size={20} color={colors.ink} />
            </View>
            <View className="flex-1">
              <Text weight="bold">{k.restaurant}</Text>
              <Text className="text-xs text-muted">
                Order {k.code} · {k.time}
              </Text>
            </View>
            <Badge label={KITCHEN[k.status] ?? k.status} tone={k.status === 'ready' ? 'success' : 'primary'} />
          </Card>
        ))}
      </View>
    </Screen>
  );
}

function TrackingPanel({ activity, showSteps }: { activity: Activity; showSteps: boolean }) {
  const isDelivery = activity.kind === 'Delivery';
  const person = isDelivery ? 'rider' : 'driver';
  const VehicleIcon = isDelivery ? Bike : Car;
  return (
    <Card className="gap-4 p-4">
      <View className="gap-1">
        <View className="flex-row flex-wrap items-center gap-2">
          <Badge label={activity.kind} />
          <Text weight="semibold" className="text-sm text-muted">{activity.headline}</Text>
        </View>
        {activity.etaMinutes != null ? (
          <Text weight="extrabold" className="text-2xl" accessibilityLiveRegion="polite">
            Approx. <Text weight="extrabold" className="text-2xl text-primary">{activity.etaMinutes} min</Text> to {activity.etaTarget}
          </Text>
        ) : null}
        <Text className="text-sm text-muted">{activity.detail}</Text>
        {!activity.gpsFresh && activity.step > 0 ? (
          <Text className="text-xs text-muted">{'Waiting for the ' + person + ' to share their location.'}</Text>
        ) : null}
      </View>
      {showSteps ? (
        <View className="flex-row" accessibilityLabel={`Step ${activity.step + 1} of ${activity.steps.length}: ${activity.steps[activity.step]}`}>
          {activity.steps.map((step, i) => (
            <View className="flex-1 items-center gap-1" key={step}>
              <View className="w-full flex-row items-center">
                <View className={i === 0 ? 'h-0.5 flex-1' : i <= activity.step ? 'h-0.5 flex-1 bg-primary' : 'h-0.5 flex-1 bg-line'} />
                <View className={i <= activity.step ? 'h-6 w-6 items-center justify-center rounded-full bg-primary' : 'h-6 w-6 items-center justify-center rounded-full bg-cream'}>
                  {i < activity.step ? <Check size={13} color={colors.white} /> :
                    i === activity.step ? <VehicleIcon size={13} color={colors.white} /> :
                    <View className="h-1.5 w-1.5 rounded-full bg-faint" />}
                </View>
                <View className={i === activity.steps.length - 1 ? 'h-0.5 flex-1' : i < activity.step ? 'h-0.5 flex-1 bg-primary' : 'h-0.5 flex-1 bg-line'} />
              </View>
              <Text weight={i === activity.step ? 'bold' : 'medium'} className="text-center text-[11px]">{step}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {activity.name || activity.plate || activity.phone ? (
        <View className="flex-row items-center gap-3 rounded-input bg-cream p-3">
          <Avatar name={activity.name ?? (isDelivery ? 'Rider' : 'Driver')} size={42} />
          <View className="min-w-0 flex-1 gap-1">
            <Text weight="bold">{activity.name ?? (isDelivery ? 'Rider' : 'Driver')}</Text>
            {activity.vehicle || activity.plate ? <Text className="text-xs text-muted">{[activity.vehicle, activity.plate].filter(Boolean).join(' · ')}</Text> : null}
          </View>
          {activity.phone ? (
            <Button title="Call" accessibilityLabel={'Call ' + person} variant="outline" className="min-h-11 px-3" textClassName="text-sm"
              icon={<Phone size={16} color={colors.primary} />} onPress={() => void Linking.openURL('tel:' + activity.phone)} />
          ) : null}
        </View>
      ) : null}
      <View className="flex-row flex-wrap items-center justify-between gap-1">
        {activity.tripCode ? <Text weight="bold" className="text-sm text-primary">{'Trip code ' + activity.tripCode}</Text> : null}
        <Button title={isDelivery ? 'Order details' : 'Trip details'} variant="ghost" className="ml-auto min-h-11 px-3" textClassName="text-sm"
          icon={<VehicleIcon size={16} color={colors.primary} />} onPress={activity.open} />
      </View>
    </Card>
  );
}
