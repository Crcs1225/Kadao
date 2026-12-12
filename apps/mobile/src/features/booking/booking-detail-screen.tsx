import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CheckCircle, CreditCard, Flag, MapPin, Search, Share2, ShieldCheck, Star, XCircle, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Pressable, TextInput, View } from 'react-native';

import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  enterStep,
  GlassCard,
  Header,
  Icon,
  InfoNote,
  Label,
  LoadingState,
  MotionView,
  RatingPill,
  Screen,
  Spinner,
  StatusSteps,
  SuccessHero,
  Text,
} from '@/components/ui';
import { shareSos, SOS_FALLBACK_ERROR } from '@/features/safety/sos';
import { OvertimeCard } from '@/features/tours/overtime-card';
import { errorMessage, pesoExact } from '@/lib/format';
import { pickupTimeLabel } from '@/lib/time';

import { FareBreakdown } from './fare-breakdown';
import { LateDriverCard } from './late-driver-card';
import { TripMap } from './trip-map';
import { TripPass } from './trip-pass';
import { ReceiptButton } from './receipt-button';

const demoPortrait = require('../../../assets/images/demo-driver.jpg');

/** Draft 05 — Booking Confirmation, plus the "finding your driver" state before it. Live via Convex. */
export function BookingDetailScreen({ bookingId, paid = false }: { bookingId: Id<'bookings'>; paid?: boolean }) {
  const booking = useQuery(api.bookings.get, { bookingId });
  const cancel = useMutation(api.bookings.cancel);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const logSos = useMutation(api.safety.logSos);

  if (!booking) {
    return (
      <Screen header={<Header title="Booking status" />}>
        <LoadingState label="Loading your booking…" />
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
      setConfirmCancel(false);
    }
  }

  const canCancel = booking.status === 'pending_payment' || booking.status === 'offering';
  const status = booking.dispatchScheduled ? 'scheduled' : booking.status;
  const live = booking.status === 'accepted' || booking.status === 'in_progress';
  const justPaid = paid && (status === 'offering' || status === 'scheduled');

  return (
    <Screen
      header={<Header title="Booking status" onBack={() => router.replace('/tourist/trips')} />}
      footer={
        canCancel ? (
          <View className="gap-2">
            {message ? <InfoNote>{message}</InfoNote> : null}
            {booking.status === 'pending_payment' ? (
              <Button
                title={`Pay ${pesoExact(booking.quote.bookingFee + booking.quote.deposit)} booking fee`}
                onPress={() => router.push({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } })}
              />
            ) : null}
            <Button title="Cancel booking" variant="outline" textClassName="text-danger" onPress={() => setConfirmCancel(true)} />
          </View>
        ) : (
          <Button title="Back to Home" variant="secondary" onPress={() => router.replace('/tourist')} />
        )
      }>
      <View className="gap-5 px-6">
        {justPaid ? (
          <SuccessHero
            title="Payment received!"
            body={status === 'scheduled' ? 'Your ride is booked. We’ll find a driver at your pickup time.' : 'We’re finding your driver now.'}
            code={booking.tripCode}
            codeLabel="Trip code"
          />
        ) : (
          <StatusHero status={status} />
        )}
        {live || status === 'offering' ? <LiveStrip status={status} /> : null}
        {STEP_OF[status] !== undefined ? (
          <Card className="p-4">
            <StatusSteps steps={STEPS} current={STEP_OF[status]!} tone={status === 'completed' ? 'success' : 'primary'} />
          </Card>
        ) : null}

        {booking.driver ? (
          <Card index={1} className="flex-row items-center gap-4">
            <DriverPortrait driver={booking.driver} />
            <View className="flex-1 gap-1">
              <Text weight="bold" className="text-base">
                {booking.driver.name}
              </Text>
              {booking.driver.demoPortrait && !booking.driver.photoUrl ? <Text className="text-xs text-muted">Demo portrait</Text> : null}
              <Badge label="Verified driver" tone="success" icon={<Icon as={ShieldCheck} size="2xs" className="text-success" />} />
              <Text className="text-xs text-muted">
                {booking.driver.vehicleDescription} • {booking.driver.plate}
              </Text>
            </View>
            <RatingPill value={booking.driver.rating} count={booking.driver.tripCount} />
          </Card>
        ) : null}

        {live ? (
          <>
            <Button title="Open live map" variant="outline" icon={<Icon as={MapPin} size="sm" className="text-primary" />}
              onPress={() => router.push({ pathname: '/tourist/live', params: { activity: bookingId } })} />
            <TripMap key={bookingId} bookingId={bookingId} role="passenger" />
          </>
        ) : null}

        <MotionView entering={enterStep(2)}>
          <TripPass
            from={booking.pickup}
            to={booking.destinationName}
            when={booking.pickupAt != null ? pickupTimeLabel(booking.pickupAt) : 'Pickup now'}
            code={booking.tripCode}
            driver={booking.driver ? { name: booking.driver.name, vehicle: booking.driver.vehicleDescription, plate: booking.driver.plate } : null}
            back={
              <>
                <FareBreakdown
                  kind={booking.kind}
                  fare={booking.quote.fare}
                  bookingFee={booking.quote.bookingFee}
                  total={booking.quote.total}
                  overtime={booking.overtime?.status === 'confirmed' ? booking.overtime.amount : 0}
                  note={false}
                />
                {booking.payment ? (
                  <Text className="text-xs text-success">
                    {`${
                      booking.payment.method === 'resort'
                        ? 'Pick-up booked and paid by your resort'
                        : `Booking fee paid${booking.payment.method === 'credit' ? ' with credit' : ` via ${booking.payment.method === 'gcash' ? 'GCash' : 'Maya'}`}`
                    } · Ref: ${booking.payment.reference}`}
                  </Text>
                ) : null}
              </>
            }
          />
        </MotionView>
        {booking.tour ? <InfoNote>{`Tour · back by ${booking.tour.cutoffTime}`}</InfoNote> : null}

        {booking.payment || booking.status === 'completed' ? (
          <ReceiptButton kind="booking" transactionId={bookingId} />
        ) : null}

        {booking.status === 'accepted' && booking.driverLateAt !== null ? <LateDriverCard bookingId={bookingId} lateAt={booking.driverLateAt} /> : null}

        {booking.overtime?.status === 'proposed' && booking.status === 'in_progress' ? (
          <OvertimeCard key={booking.overtime.proposedAt} bookingId={bookingId} overtime={booking.overtime} cutoff={booking.tour?.cutoffTime ?? ''} />
        ) : null}

        {live ? (
          <Button
            title="SOS · share my location"
            variant="danger"
            icon={<Icon as={Share2} size="md" className="text-white" />}
            loading={sharing}
            onPress={() => {
              setSharing(true);
              setSosError(null);
              void shareSos(
                {
                  bookingId,
                  driverName: booking.driver?.name,
                  plate: booking.driver?.plate,
                  vehicle: booking.driver?.vehicleDescription,
                  tripCode: booking.tripCode,
                  destination: booking.destinationName,
                },
                logSos,
              )
                .catch(() => setSosError(SOS_FALLBACK_ERROR))
                .finally(() => setSharing(false));
            }}
          />
        ) : null}
        {sosError ? <InfoNote tone="error">{sosError}</InfoNote> : null}

        {booking.status === 'completed' && booking.driver ? <RateTrip bookingId={bookingId} driverName={booking.driver.name} /> : null}

        {booking.driver && booking.status !== 'cancelled' ? (
          <Pressable
            onPress={() => router.push({ pathname: '/tourist/report/[bookingId]', params: { bookingId } })}
            className="flex-row items-center justify-center gap-2 py-2">
            <Icon as={Flag} size="xs" className="text-muted" />
            <Text weight="semibold" className="text-sm text-muted">
              Report a problem
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ConfirmDialog
        open={confirmCancel}
        tone="danger"
        icon={<Icon as={XCircle} size="xl" className="text-danger" />}
        title="Cancel this booking?"
        message="Any booking fee you paid goes back to your Kadao credit."
        confirmLabel="Cancel booking"
        loading={cancelling}
        onConfirm={() => void onCancel()}
        onClose={() => setConfirmCancel(false)}
      />
    </Screen>
  );
}

/** Live status pill: a pulsing dot and what is happening now. */
function LiveStrip({ status }: { status: string }) {
  const label = status === 'offering' ? 'Looking for a driver' : status === 'accepted' ? 'Driver on the way' : 'Trip in progress';
  return (
    <View className="flex-row items-center justify-center">
      <View className="flex-row items-center gap-2 rounded-full bg-success-soft px-4 py-2">
        <LiveDot />
        <Text weight="bold" className="text-xs text-success">
          {label}
        </Text>
      </View>
    </View>
  );
}

function LiveDot() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(withTiming(1, { duration: 1000 }), -1);
  }, [p]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - p.value), transform: [{ scale: 1 + p.value * 1.6 }] }));
  return (
    <View className="h-2.5 w-2.5 items-center justify-center">
      <Animated.View style={[{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: colors.success }, ring]} />
      <View className="h-2.5 w-2.5 rounded-full bg-success" />
    </View>
  );
}

const STEPS = ['Paid', 'Finding', 'Coming', 'On trip', 'Done'];
const STEP_OF: Record<string, number> = { pending_payment: 0, offering: 1, scheduled: 1, accepted: 2, in_progress: 3, completed: 4 };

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
        <Pressable
          key={n}
          disabled={!onChange}
          accessibilityRole="button"
          accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
          onPress={() => onChange?.(n)}
          hitSlop={6}>
          <Star size={32} color={colors.star} fill={n <= value ? colors.star : 'transparent'} />
        </Pressable>
      ))}
    </View>
  );
}

function DriverPortrait({ driver }: { driver: { name: string; photoUrl: string | null; demoPortrait: boolean } }) {
  const [failedSource, setFailedSource] = useState<string | number | null>(null);
  const source = driver.photoUrl ?? (driver.demoPortrait ? demoPortrait : null);
  return source && source !== failedSource ? (
    <Image source={source} style={{ width: 56, height: 56, borderRadius: 28 }} contentFit="cover" onError={() => setFailedSource(source)} />
  ) : (
    <Avatar name={driver.name} size={56} />
  );
}

function StatusHero({ status }: { status: string }) {
  const content: Record<string, { Glyph: LucideIcon; tone: string; title: string; body: string }> = {
    pending_payment: { Glyph: CreditCard, tone: 'text-warning', title: 'Waiting for payment', body: 'Pay the booking fee to confirm your pickup request.' },
    offering: {
      Glyph: Search,
      tone: 'text-primary',
      title: 'Finding your driver',
      body: 'Your ride is offered to nearby drivers in turn. Each has 30 seconds to accept.',
    },
    scheduled: { Glyph: CheckCircle, tone: 'text-success', title: 'Ride scheduled', body: 'We’ll look for a driver at your pickup time.' },
    accepted: { Glyph: CheckCircle, tone: 'text-success', title: 'Booking confirmed!', body: 'Your driver is on the way.' },
    in_progress: { Glyph: CheckCircle, tone: 'text-primary', title: 'On your trip', body: 'Enjoy your trip!' },
    completed: { Glyph: CheckCircle, tone: 'text-success', title: 'Trip completed', body: 'Thanks for riding with Kadao.' },
    cancelled: { Glyph: XCircle, tone: 'text-faint', title: 'Booking cancelled', body: 'Any paid booking fee was added to your credit.' },
    no_show: { Glyph: XCircle, tone: 'text-danger', title: 'Marked as no-show', body: 'Contact support if this is wrong.' },
  };
  const c = content[status] ?? content.offering!;
  return (
    <MotionView entering={enterStep(0)} className="items-center gap-2 py-3">
      <GlassCard className="h-24 w-24 items-center justify-center rounded-full shadow-soft">
        {status === 'offering' ? <Spinner size="large" /> : <Icon as={c.Glyph} className={`h-10 w-10 ${c.tone}`} />}
      </GlassCard>
      <Text weight="extrabold" className="mt-2 text-2xl tracking-tight">
        {c.title}
      </Text>
      <Text className="text-center text-sm text-muted">{c.body}</Text>
    </MotionView>
  );
}
