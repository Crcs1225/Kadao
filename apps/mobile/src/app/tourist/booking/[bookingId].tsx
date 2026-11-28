import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle, CreditCard, Search, ShieldCheck, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Avatar, Badge, Button, Card, FareBreakdown, Header, Label, RatingPill, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { pickupTimeLabel } from '@/lib/time';

const demoPortrait = require('../../../../assets/images/demo-driver.jpg');

/** Draft 05 — Booking Confirmation, plus the "finding your driver" state before it. Live via Convex. */
export default function BookingStatus() {
  const { bookingId } = useLocalSearchParams<{ bookingId: Id<'bookings'> }>();
  const booking = useQuery(api.bookings.get, { bookingId });
  const cancel = useMutation(api.bookings.cancel);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  if (!booking) {
    return (
      <Screen header={<Header title="Booking Status" />}>
        <ActivityIndicator className="mt-16" color={colors.primary} />
      </Screen>
    );
  }

  async function onCancel() {
    setCancelling(true);
    try {
      const { credited } = await cancel({ bookingId });
      setMessage(credited > 0 ? `Cancelled. ${pesoExact(credited)} was added to your credit.` : 'Booking cancelled.');
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setCancelling(false);
    }
  }

  const canCancel = booking.status === 'pending_payment' || booking.status === 'offering';

  return (
    <Screen
      header={<Header title="Booking Status" onBack={() => router.replace('/tourist/trips')} />}
      footer={
        canCancel ? (
          <View className="gap-2">
            {message ? <Text className="text-sm text-muted">{message}</Text> : null}
            {booking.status === 'pending_payment' ? (
              <Button
                title={`Pay ${pesoExact(booking.quote.bookingFee + booking.quote.deposit)} booking fee`}
                onPress={() => router.push({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } })}
              />
            ) : null}
            <Button title="Cancel booking" variant="outline" loading={cancelling} onPress={() => void onCancel()} />
          </View>
        ) : (
          <Button title="Back to Home" variant="secondary" onPress={() => router.replace('/tourist')} />
        )
      }>
      <View className="gap-5 px-6">
        <StatusHero status={booking.dispatchScheduled ? 'scheduled' : booking.status} />

        {booking.driver ? (
          <Card className="flex-row items-center gap-4">
            <DriverPortrait driver={booking.driver} />
            <View className="flex-1 gap-1">
              <Text weight="bold" className="text-base">
                {booking.driver.name}
              </Text>
              {booking.driver.demoPortrait && !booking.driver.photoUrl ? <Text className="text-xs text-muted">Demo portrait</Text> : null}
              <Badge label="TODA Verified" icon={<ShieldCheck size={10} color={colors.primary} />} />
              <Text className="text-xs text-muted">
                {booking.driver.vehicleDescription} • {booking.driver.plate}
              </Text>
            </View>
            <RatingPill value={booking.driver.rating} count={booking.driver.tripCount} />
          </Card>
        ) : null}

        <Card className="items-center gap-1">
          <Label>Trip code — show this to your driver</Label>
          <Text weight="extrabold" className="mt-1 text-4xl tracking-widest text-primary">
            {booking.tripCode}
          </Text>
        </Card>

        <Card className="gap-3">
          <Detail label="Pickup Location" value={booking.pickup} />
          {booking.pickupAt != null ? <Detail label="Pickup Time" value={pickupTimeLabel(booking.pickupAt)} /> : null}
          <Detail label="Destination" value={booking.destinationName} />
        </Card>

        <Card>
          <FareBreakdown fare={booking.quote.fare} bookingFee={booking.quote.bookingFee} total={booking.quote.total} note={false} />
          {booking.payment ? (
            <View className="mt-3 flex-row items-center gap-2 rounded-2xl bg-success-soft p-3">
              <CreditCard size={16} color={colors.success} />
              <Text className="flex-1 text-xs text-success">
                Booking fee paid{booking.payment.method === 'credit' ? ' with credit' : ` via ${booking.payment.method === 'gcash' ? 'GCash' : 'Maya'}`} · Ref: {booking.payment.reference}
              </Text>
            </View>
          ) : null}
        </Card>
      </View>
    </Screen>
  );
}

function DriverPortrait({ driver }: { driver: { name: string; photoUrl: string | null; demoPortrait: boolean } }) {
  const [failedSource, setFailedSource] = useState<string | number | null>(null);
  const source = driver.photoUrl ?? (driver.demoPortrait ? demoPortrait : null);
  return source && source !== failedSource
    ? <Image source={source} style={{ width: 56, height: 56, borderRadius: 28 }} contentFit="cover" onError={() => setFailedSource(source)} />
    : <Avatar name={driver.name} size={56} />;
}

function StatusHero({ status }: { status: string }) {
  const content: Record<string, { icon: React.ReactNode; title: string; body: string }> = {
    pending_payment: { icon: <CreditCard size={36} color={colors.warning} />, title: 'Waiting for payment', body: 'Pay the booking fee to confirm your pickup request.' },
    offering: {
      icon: <Search size={36} color={colors.primary} />,
      title: 'Finding your driver',
      body: 'Your ride is offered to affiliated TODA drivers in turn. Each driver has 30 seconds to accept.',
    },
    scheduled: { icon: <CheckCircle size={36} color={colors.success} />, title: 'Ride scheduled', body: 'We’ll look for a TODA driver at your pickup time.' },
    accepted: { icon: <CheckCircle size={36} color={colors.success} />, title: 'Booking Confirmed!', body: 'Your driver is on the way.' },
    in_progress: { icon: <CheckCircle size={36} color={colors.primary} />, title: 'On your trip', body: 'Enjoy Bolinao!' },
    completed: { icon: <CheckCircle size={36} color={colors.success} />, title: 'Trip completed', body: 'Thanks for riding with TODA.' },
    cancelled: { icon: <XCircle size={36} color={colors.faint} />, title: 'Booking cancelled', body: 'Any paid booking fee was added to your credit.' },
    no_show: { icon: <XCircle size={36} color={colors.danger} />, title: 'Marked as no-show', body: 'Contact support if this is wrong.' },
  };
  const c = content[status] ?? content.offering!;
  return (
    <View className="items-center gap-2 py-4">
      <View className="h-20 w-20 items-center justify-center rounded-full bg-white shadow-soft">{c.icon}</View>
      <Text weight="extrabold" className="mt-2 text-2xl tracking-tight">
        {c.title}
      </Text>
      <Text className="text-center text-sm text-muted">{c.body}</Text>
      {status === 'offering' ? <ActivityIndicator className="mt-2" color={colors.primary} /> : null}
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Label>{label}</Label>
      <Text weight="semibold" className="mt-1">
        {value}
      </Text>
    </View>
  );
}
