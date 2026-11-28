import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle, CreditCard, Flag, Search, Share2, ShieldCheck, Star, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { Avatar, Badge, Button, Card, FareBreakdown, Header, Label, RatingPill, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { shareSos, SOS_FALLBACK_ERROR } from '@/lib/sos';
import { pickupTimeLabel } from '@/lib/time';

const demoPortrait = require('../../../../assets/images/demo-driver.jpg');

/** Draft 05 — Booking Confirmation, plus the "finding your driver" state before it. Live via Convex. */
export default function BookingStatus() {
  const { bookingId } = useLocalSearchParams<{ bookingId: Id<'bookings'> }>();
  const booking = useQuery(api.bookings.get, { bookingId });
  const cancel = useMutation(api.bookings.cancel);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const logSos = useMutation(api.safety.logSos);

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

        {booking.overtime?.status === 'proposed' && booking.status === 'in_progress' ? <OvertimeCard key={booking.overtime.proposedAt} bookingId={bookingId} overtime={booking.overtime} cutoff={booking.tour?.cutoffTime ?? ''} /> : null}

        {booking.status === 'accepted' || booking.status === 'in_progress' ? (
          <Button
            title="SOS · share my location"
            variant="danger"
            icon={<Share2 size={18} color={colors.white} />}
            loading={sharing}
            onPress={() => {
              setSharing(true);
              setSosError(null);
              void shareSos(
                { bookingId, driverName: booking.driver?.name, plate: booking.driver?.plate, vehicle: booking.driver?.vehicleDescription, tripCode: booking.tripCode, destination: booking.destinationName },
                logSos,
              )
                .catch(() => setSosError(SOS_FALLBACK_ERROR))
                .finally(() => setSharing(false));
            }}
          />
        ) : null}
        {sosError ? <Text className="text-sm text-danger">{sosError}</Text> : null}

        {booking.status === 'completed' && booking.driver ? <RateTrip bookingId={bookingId} driverName={booking.driver.name} /> : null}

        {booking.tour ? (
          <Card className="gap-2">
            <Label>Tour · back by {booking.tour.cutoffTime}</Label>
            <Text className="text-sm text-muted">{booking.destinationName}</Text>
          </Card>
        ) : null}

        <Card>
          <FareBreakdown
            kind={booking.kind}
            fare={booking.quote.fare}
            bookingFee={booking.quote.bookingFee}
            total={booking.quote.total}
            overtime={booking.overtime?.status === 'confirmed' ? booking.overtime.amount : 0}
            note={false}
          />
          {booking.payment ? (
            <View className="mt-3 flex-row items-center gap-2 rounded-2xl bg-success-soft p-3">
              <CreditCard size={16} color={colors.success} />
              <Text className="flex-1 text-xs text-success">
                {booking.payment.method === 'resort'
                  ? 'Pick-up booked and paid by your resort'
                  : `Booking fee paid${booking.payment.method === 'credit' ? ' with credit' : ` via ${booking.payment.method === 'gcash' ? 'GCash' : 'Maya'}`}`}{' '}
                · Ref: {booking.payment.reference}
              </Text>
            </View>
          ) : null}
        </Card>

        {booking.driver && booking.status !== 'cancelled' ? (
          <Pressable onPress={() => router.push({ pathname: '/tourist/report/[bookingId]', params: { bookingId } })} className="flex-row items-center justify-center gap-2 py-2">
            <Flag size={14} color={colors.muted} />
            <Text weight="semibold" className="text-sm text-muted">
              Report a problem
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Screen>
  );
}

/** D-07: the driver asked for time past the cutoff. Nothing is charged unless the tourist confirms. */
function OvertimeCard({ bookingId, overtime, cutoff }: { bookingId: Id<'bookings'>; overtime: { minutesPastCutoff: number; extraStop: string | null; amount: number; proposedAt: number }; cutoff: string }) {
  const respond = useMutation(api.tours.respondOvertime);
  const [pending, setPending] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setPending(accept ? 'yes' : 'no');
    setError(null);
    // proposedAt: the server refuses the answer if the driver changed the request meanwhile.
    respond({ bookingId, proposedAt: overtime.proposedAt, accept })
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setPending(null));
  };
  return (
    <Card className="gap-3 border-warning">
      <Label>Your driver asks for extra time</Label>
      <Text weight="semibold">
        {overtime.minutesPastCutoff} min past the {cutoff} cutoff{overtime.extraStop ? `, with a stop at ${overtime.extraStop}` : ''}
      </Text>
      <Text weight="extrabold" className="text-2xl text-primary">
        {pesoExact(overtime.amount)} <Text className="text-sm text-muted">cash to your driver</Text>
      </Text>
      <Text className="text-xs text-muted">Per started hour plus the return fee for far spots. If you decline, nothing is added.</Text>
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <View className="flex-row gap-3">
        <Button title="Decline" variant="outline" className="flex-1" loading={pending === 'no'} disabled={pending !== null} onPress={() => answer(false)} />
        <Button title="Confirm" className="flex-1" loading={pending === 'yes'} disabled={pending !== null} onPress={() => answer(true)} />
      </View>
    </Card>
  );
}

/** Draft 17 — Post-Trip Rating (D-12). Once per trip; tips are cash only. */
function RateTrip({ bookingId, driverName }: { bookingId: Id<'bookings'>; driverName: string }) {
  const existing = useQuery(api.reviews.forBooking, { bookingId });
  const create = useMutation(api.reviews.create);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (existing === undefined) return null;
  if (existing) {
    return (
      <Card className="items-center gap-1">
        <Label>You rated this trip</Label>
        <Stars value={existing.rating} />
      </Card>
    );
  }
  return (
    <Card className="gap-3">
      <Label>How was your ride with {driverName.split(' ')[0]}?</Label>
      <Stars value={rating} onChange={setRating} />
      <TextInput
        multiline
        maxLength={500}
        value={comment}
        onChangeText={setComment}
        placeholder="Anything to add? (optional)"
        placeholderTextColor={colors.faint}
        className="min-h-20 rounded-field bg-cream p-4 font-sans text-base text-ink"
        textAlignVertical="top"
      />
      <Text className="text-xs text-faint">Tips are given in cash to your driver.</Text>
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button
        title="Send rating"
        disabled={rating === 0}
        loading={pending}
        onPress={() => {
          setPending(true);
          setError(null);
          create({ bookingId, rating, comment })
            .catch((e: unknown) => setError(errorMessage(e)))
            .finally(() => setPending(false));
        }}
      />
    </Card>
  );
}

function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  return (
    <View className="flex-row gap-2">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} disabled={!onChange} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} onPress={() => onChange?.(n)} hitSlop={6}>
          <Star size={32} color={colors.star} fill={n <= value ? colors.star : 'transparent'} />
        </Pressable>
      ))}
    </View>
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
