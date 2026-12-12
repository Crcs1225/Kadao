import { api } from '@kadao/backend/api';
import { isFreshPoint } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';

import { Badge, Button, Card, EmptyState, Header, Label, Screen, Text } from '@/components/ui';
import { manilaToday } from '@/lib/time';

import type { MapPoint } from './live-map-data';
import { LiveMapView } from './live-map-view';

const KITCHEN: Record<string, string> = { confirmed: 'Accepted', preparing: 'Preparing', cooking: 'Cooking', ready: 'Ready' };

/** Everything happening now on one map: rides (pickup, drop-off, driver) and deliveries (rider, your pin). */
export function LiveScreen() {
  const focused = useIsFocused();
  const [now, setNow] = useState(() => Date.now());
  const live = useQuery(api.live.mine, focused ? { today: manilaToday(now) } : 'skip');
  // Re-check freshness on-device without polling Convex.
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []));
  if (live === undefined) return <Screen header={<Header title="Live map" />}><ActivityIndicator className="mt-10" color={colors.primary} /></Screen>;

  const points: MapPoint[] = [];
  for (const r of live.rides) {
    if (r.pickup) points.push({ id: `${r.bookingId}-pickup`, ...r.pickup, color: colors.primary, label: 'Pickup' });
    if (r.dropoff) points.push({ id: `${r.bookingId}-dropoff`, ...r.dropoff, color: '#3A86FF', label: 'Drop-off' });
    if (r.driver && isFreshPoint(r.driver, now)) points.push({ id: `${r.bookingId}-driver`, lat: r.driver.lat, lng: r.driver.lng, color: colors.success, label: r.driverName ?? 'Driver' });
  }
  for (const d of live.deliveries) {
    if (d.pin) points.push({ id: `${d.orderId}-destination`, ...d.pin, color: '#3A86FF', label: 'You' });
    if (d.rider && isFreshPoint(d.rider, now)) points.push({ id: `${d.orderId}-rider`, lat: d.rider.lat, lng: d.rider.lng, color: colors.success, label: d.riderName ?? 'Rider' });
  }
  const nothing = live.rides.length + live.deliveries.length + live.kitchen.length === 0;

  return (
    <Screen header={<Header title="Live map" />}>
      <View className="gap-4 px-6">
        {nothing ? <EmptyState title="Nothing happening right now" body="Rides, deliveries and food being prepared show here live." /> : <LiveMapView points={points} />}
        {live.rides.map((r) => (
          <Card key={r.bookingId} onPress={() => router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: r.bookingId } })} className="gap-1">
            <View className="flex-row items-center justify-between"><Text weight="bold" className="flex-1">{r.headline}</Text><Badge label={r.kind === 'tour' ? 'Tour' : 'Ride'} /></View>
            <Text className="text-xs text-muted">{r.pickupName}{r.dropoffName ? ` → ${r.dropoffName}` : ''}</Text>
            {r.driverName ? <Text className="text-sm">{r.driverName} · {r.vehicle} {r.plate}</Text> : null}
            {r.tripCode ? <Text weight="bold" className="text-sm text-primary">Trip code {r.tripCode}</Text> : null}
            {r.etaMinutes != null && isFreshPoint(r.driver, now) ? (
              <Text weight="semibold" className="text-sm text-primary">
                {`Approx. ${r.etaMinutes} min to ${r.status === 'accepted' ? 'pickup' : 'drop-off'}`}
              </Text>
            ) : null}
            {!isFreshPoint(r.driver, now) && r.status !== 'offering' ? <Text className="text-xs text-muted">{"Waiting for the driver's location…"}</Text> : null}
          </Card>
        ))}
        {live.deliveries.map((d) => (
          <Card key={d.orderId} onPress={() => router.push({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: d.orderId } })} className="gap-1">
            <View className="flex-row items-center justify-between"><Text weight="bold" className="flex-1">Order {d.code} on the way</Text><Badge label="Delivery" /></View>
            <Text className="text-xs text-muted">{d.restaurant} → {d.address}</Text>
            {d.riderName ? <Text className="text-sm">{d.riderName}{d.plate ? ` · ${d.plate}` : ''}</Text> : null}
            {!isFreshPoint(d.rider, now) ? <Text className="text-xs text-muted">{"The rider's location shows once they share it."}</Text> : null}
            {d.riderPhone ? <Button title="Call the rider" variant="ghost" onPress={() => void Linking.openURL(`tel:${d.riderPhone}`)} /> : null}
          </Card>
        ))}
        {live.kitchen.length ? <Label>In the kitchen</Label> : null}
        {live.kitchen.map((k) => (
          <Card key={k.orderId} onPress={() => router.push({ pathname: '/tourist/restaurants/order/[orderId]', params: { orderId: k.orderId } })} className="flex-row items-center justify-between">
            <View className="flex-1"><Text weight="bold">{k.restaurant}</Text><Text className="text-xs text-muted">Order {k.code} · {k.time}</Text></View>
            <Badge label={KITCHEN[k.status] ?? k.status} tone={k.status === 'ready' ? 'success' : 'primary'} />
          </Card>
        ))}
      </View>
    </Screen>
  );
}
