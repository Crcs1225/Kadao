import { api } from '@kadao/backend/api';
import { isFreshPoint } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Badge, Button, Card, EmptyState, Header, Label, Loading, Screen, Text } from '@/components/ui';
import { manilaToday } from '@/lib/time';

import { LiveMap } from '@/features/maps/live-map';
import type { MapPin } from '@/features/maps/map-pin';

const KITCHEN: Record<string, string> = { confirmed: 'Accepted', preparing: 'Preparing', cooking: 'Cooking', ready: 'Ready' };

/** Everything happening now on one map: rides (pickup, drop-off, driver) and deliveries (rider, your pin). */
export function LiveScreen() {
  const live = useQuery(api.live.mine, { today: manilaToday() });
  // Re-check freshness every 15 s so a stopped phone's last position fades out.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  if (live === undefined) return <Screen header={<Header title="Live" />}><Loading /></Screen>;

  const points: MapPin[] = [];
  for (const r of live.rides) {
    if (r.pickup) points.push({ ...r.pickup, color: colors.primary, title: 'Pickup', id: `pickup-${r.bookingId}` });
    if (r.dropoff) points.push({ ...r.dropoff, color: '#3A86FF', title: 'Drop-off', id: `dropoff-${r.bookingId}` });
    if (isFreshPoint(r.driver, now)) points.push({ lat: r.driver!.lat, lng: r.driver!.lng, color: colors.success, title: r.driverName ?? 'Driver', id: `driver-${r.bookingId}` });
  }
  for (const d of live.deliveries) {
    if (d.pin) points.push({ ...d.pin, color: '#3A86FF', title: 'You', id: `you-${d.orderId}` });
    if (isFreshPoint(d.rider, now)) points.push({ lat: d.rider!.lat, lng: d.rider!.lng, color: colors.success, title: d.riderName ?? 'Rider', id: `rider-${d.orderId}` });
  }
  const nothing = live.rides.length + live.deliveries.length + live.kitchen.length === 0;

  return (
    <Screen header={<Header title="Live" />}>
      <View className="gap-4 px-6">
        {nothing ? <EmptyState title="Nothing happening right now" body="Rides, deliveries and food being prepared show here live." /> : <LiveMap pins={points} />}
        {live.rides.map((r) => (
          <Card key={r.bookingId} onPress={() => router.push({ pathname: '/tourist/booking/[bookingId]', params: { bookingId: r.bookingId } })} className="gap-1">
            <View className="flex-row items-center justify-between"><Text weight="bold" className="flex-1">{r.headline}</Text><Badge label={r.kind === 'tour' ? 'Tour' : 'Ride'} /></View>
            <Text className="text-xs text-muted">{r.pickupName}{r.dropoffName ? ` → ${r.dropoffName}` : ''}</Text>
            {r.driverName ? <Text className="text-sm">{r.driverName} · {r.vehicle} {r.plate}</Text> : null}
            {r.tripCode ? <Text weight="bold" className="text-sm text-primary">Trip code {r.tripCode}</Text> : null}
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
