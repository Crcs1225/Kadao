import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CheckCircle, CreditCard, Flag, MapPin, Search, Share2, ShieldCheck, XCircle, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Alert } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import {
  Segmented,
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  enterStep,
  ErrorText,
  GlassCard,
  Header,
  Icon,
  InfoNote,
  Input,
  Label,
  LoadingState,
  MotionView,
  RatingPill,
  Screen,
  Spinner,
  StarRating,
  StatusSteps,
  SuccessHero,
  Text,
  TextButton,
} from '@/components/ui';
import { SpotPhotoSubmission } from '@/features/places/spot-photo-submission';
import { shareSos, SOS_FALLBACK_ERROR } from '@/features/safety/sos';
import { ExtrasCard } from './extras-card';
import { OvertimeCard } from '@/features/tours/overtime-card';
import { errorMessage, pesoExact } from '@/lib/format';
import { useProfile } from '@/lib/session';
import { pickupTimeLabel } from '@/lib/time';

import { ContactButtons } from './contact-buttons';
import { FareBreakdown } from './fare-breakdown';
import { LateDriverCard } from './late-driver-card';
import { TripMap } from './trip-map';
import { ChatButton } from '@/features/chat/chat-button';
import { useT } from '@/lib/i18n';
import { TripPass } from './trip-pass';
import { ReceiptButton } from './receipt-button';

const demoPortrait = require('../../../assets/images/demo-driver.jpg');

/** Draft 05 — Booking Confirmation, plus the "finding your driver" state before it. Live via Convex. */
export function BookingDetailScreen({ bookingId, paid = false }: { bookingId: Id<'bookings'>; paid?: boolean }) {
  const t = useT();
  const booking = useQuery(api.bookings.get, { bookingId });
  const cancel = useMutation(api.bookings.cancel);
  const askOtherDriver = useMutation(api.bookings.askOtherDriver);
  const [changing, setChanging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const [refundToCredit, setRefundToCredit] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const me = useProfile()?._id ?? null;

  if (!booking) {
    return (
      <Screen header={<Header title={t("Booking Status")} />}>
        <LoadingState label={t('Loading your booking…')} />
      </Screen>
    );
  }

  async function onCancel() {
    setCancelling(true);
    try {
      const r = await cancel({ bookingId, refundTo: refundToCredit ? 'credit' : 'method' });
      setMessage(r.message ? `${t('Booking cancelled.')} ${r.message}` : t('Booking cancelled.'));
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setCancelling(false);
      setConfirmCancel(false);
    }
  }

  // Booked ahead: the driver is confirmed first and only on the way near the pickup time.
  const ahead = booking.charter !== null && booking.pickupAt !== null && booking.pickupAt - openedAt > 60 * 60_000;
  // A booked ride with a driver can still be cancelled: free until 24 h before pickup, then partly kept.
  const charterCancel = booking.charterCancel;
  const canCancel = booking.status === 'pending_payment' || booking.status === 'offering' || charterCancel !== null;

  // A payment by GCash or Maya can go back there, or become Kadao credit.
  const canRefundTo = (booking.status === 'offering' || charterCancel !== null) && (booking.payment?.method === 'gcash' || booking.payment?.method === 'maya');

  const status = booking.dispatchScheduled ? 'scheduled' : booking.status === 'offering' && booking.charter ? 'booked' : booking.status === 'accepted' && ahead ? 'confirmed' : booking.status;
  const live = (booking.status === 'accepted' && !ahead) || booking.status === 'in_progress';
  const justPaid = paid && (status === 'offering' || status === 'scheduled' || status === 'booked');

  function confirmOtherDriver() {
    Alert.alert(t('Ask for a different driver?'), t('Your driver is told, it is not held against them, and we find you another driver. You can do this once for this ride.'), [
      { text: t('Keep this driver'), style: 'cancel' },
      { text: t('Find another driver'), onPress: () => {
        setChanging(true);
        void askOtherDriver({ bookingId })
          .then(() => setMessage(t('We are finding you another driver. What you paid stays the same.')))
          .catch((e: unknown) => setMessage(errorMessage(e)))
          .finally(() => setChanging(false));
      } },
    ]);
  }

  return (
    <Screen
      header={<Header title={t("Booking Status")} onBack={() => router.replace('/tourist/trips')} />}
      footer={
        canCancel ? (
          <Box className="gap-2">
            {message ? <InfoNote>{message}</InfoNote> : null}
            {booking.status === 'pending_payment' ? (
              <Button
                title={t('Pay {amount}', { amount: pesoExact(booking.quote.prepaid ? booking.quote.total : booking.quote.bookingFee + booking.quote.deposit) })}
                onPress={() => router.push({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } })}
              />
            ) : null}
            {booking.otherDriver?.allowed ? (
              <Button title={t("Ask for a different driver")} variant="outline" loading={changing} onPress={confirmOtherDriver} />
            ) : null}
            <Button title={t("Cancel booking")} variant="outline" textClassName="text-danger" onPress={() => setConfirmCancel(true)} />
          </Box>
        ) : (
          <Button title={t("Back to Home")} variant="secondary" onPress={() => router.replace('/tourist')} />
        )
      }>
      <Box className="gap-5 px-6">
        {justPaid ? (
          <SuccessHero
            title={t('Payment received!')}
            body={status === 'scheduled' ? 'Your ride is booked. We’ll find a driver at your pickup time.' : 'We’re finding your driver now.'}
            code={booking.tripCode}
            codeLabel="Trip code"
          />
        ) : (
          <StatusHero status={status === 'accepted' && booking.arrivedAt !== null ? 'arrived' : status} />
        )}
        {live || status === 'offering' ? <LiveStrip status={status === 'accepted' && booking.arrivedAt !== null ? 'arrived' : status} /> : null}
        {STEP_OF[status] !== undefined ? (
          <Card className="p-4">
            <StatusSteps steps={STEPS} current={STEP_OF[status]!} tone={status === 'completed' ? 'success' : 'primary'} />
          </Card>
        ) : null}

        {booking.overtime?.status === 'proposed' && booking.status === 'in_progress' ? <OvertimeCard key={booking.overtime.proposedAt} bookingId={bookingId} overtime={booking.overtime} cutoff={booking.tour?.cutoffTime ?? ''} /> : null}
        {booking.extras?.status === 'proposed' && booking.status === 'in_progress' ? <ExtrasCard key={booking.extras.proposedAt} bookingId={bookingId} extras={booking.extras} /> : null}

        {booking.status === 'accepted' && booking.arrivedAt !== null ? (
          <Card className="gap-1 border-success bg-success-soft">
            <Box className="flex-row items-center gap-2">
              <CheckCircle size={18} color={colors.success} />
              <Text accessibilityRole="alert" weight="extrabold" className="text-base">{t("Your driver has arrived")}</Text>
            </Box>
            <Text className="text-sm">{t('{name} is waiting at {place}. Show your ride QR to start the ride.', { name: booking.driver?.name.split(/\s+/)[0] ?? t('Your driver'), place: booking.pickup })}</Text>
          </Card>
        ) : null}

        {booking.driver ? (
          <Card className="gap-3">
          <Box className="flex-row items-center gap-4">
            <DriverPortrait driver={booking.driver} />
            <Box className="flex-1 gap-1">
              <Text weight="bold" className="text-base">
                {booking.driver.name}
              </Text>
              {booking.driver.demoPortrait && !booking.driver.photoUrl ? <Text className="text-xs text-muted">{t("Demo portrait")}</Text> : null}
              <Badge label={t("Verified")} tone="success" icon={<Icon as={ShieldCheck} size="2xs" className="text-success" />} />
              <Text className="text-xs text-muted">
                {booking.driver.vehicleDescription} • {booking.driver.plate}
              </Text>
            </Box>
            <RatingPill value={booking.driver.rating} count={booking.driver.tripCount} />
          </Box>
          {booking.status === 'accepted' || booking.status === 'in_progress'
            ? <ContactButtons phone={booking.driver.phone} who={booking.driver.name.split(/\s+/)[0] ?? t('Your driver')} /> : null}
          {booking.status !== 'cancelled' ? <ChatButton thread={{ kind: 'ride', id: bookingId }} label={t('Message {name}', { name: booking.driver.name.split(/\s+/)[0] ?? '' })} className="mt-3" /> : null}
          </Card>
        ) : null}

        {live ? (
          <>
            <Button title={t('Open live map')} variant="outline" icon={<Icon as={MapPin} size="sm" className="text-primary" />}
              onPress={() => router.push({ pathname: '/tourist/live', params: { activity: bookingId } })} />
            <TripMap key={bookingId} bookingId={bookingId} role="passenger" />
          </>
        ) : null}

        <MotionView entering={enterStep(2)} className="gap-2">
          <Text className="text-sm text-muted">{booking.pickupAt != null ? pickupTimeLabel(booking.pickupAt) : t('Pickup now')}</Text>
          <TripPass
            matching={booking.status === 'offering' && !booking.dispatchScheduled}
            from={booking.pickup}
            to={booking.destinationName}
            code={booking.tripCode}
            secret={booking.qrSecret}
            qr={(booking.status === 'accepted' || booking.status === 'in_progress') && booking.driver != null}
            driver={booking.driver ? { name: booking.driver.name, vehicle: booking.driver.vehicleDescription, plate: booking.driver.plate } : null}
            back={
              <>
                <FareBreakdown
                  kind={booking.kind}
                  fare={booking.quote.fare}
                  bookingFee={booking.quote.bookingFee}
                  total={booking.quote.total}
                  overtime={(booking.overtime?.status === 'confirmed' ? booking.overtime.amount : 0) + (booking.extras?.status === 'confirmed' ? booking.extras.amount : 0)}
                  prepaid={booking.quote.prepaid === true}
                  note={false}
                />
                {booking.payment ? (
                  <Box className="flex-row items-center gap-2 rounded-2xl bg-success-soft p-3">
                    <CreditCard size={16} color={colors.success} />
                    <Text className="flex-1 text-xs text-success">
                      {booking.payment.method === 'resort'
                        ? t('Pick-up booked and paid by your resort')
                        : `${booking.quote.prepaid ? t('Paid in full') : t('Booking fee paid')} · ${booking.payment.method === 'credit' ? t('Kadao credit') : booking.payment.method === 'gcash' ? 'GCash' : 'Maya'}`}{' '}
                      · {t('ref')} {booking.payment.reference}
                    </Text>
                  </Box>
                ) : null}
              </>
            }
          />
        </MotionView>

        {booking.payment || booking.status === 'completed' ? (
          <ReceiptButton kind="booking" transactionId={bookingId} />
        ) : null}
        {booking.spotPhoto ? <SpotPhotoSubmission bookingId={bookingId} spot={booking.spotPhoto} /> : null}

        {booking.status === 'accepted' && booking.driverLateAt !== null ? <LateDriverCard bookingId={bookingId} lateAt={booking.driverLateAt} arrived={booking.arrivedAt !== null} /> : null}

        {booking.status === 'accepted' || booking.status === 'in_progress' ? (
          <Button
            title={t("SOS · share my location")}
            variant="danger"
            icon={<Icon as={Share2} size="md" className="text-white" />}
            loading={sharing}
            onPress={() => {
              setSharing(true);
              setSosError(null);
              void shareSos(
                me,
                { bookingId, driverName: booking.driver?.name, plate: booking.driver?.plate, vehicle: booking.driver?.vehicleDescription, tripCode: booking.tripCode, destination: booking.destinationName },
              )
                .catch(() => setSosError(SOS_FALLBACK_ERROR))
                .finally(() => setSharing(false));
            }}
          />
        ) : null}
        {sosError ? <InfoNote tone="error">{sosError}</InfoNote> : null}

        {booking.status === 'completed' && booking.driver ? <RateTrip bookingId={bookingId} driverName={booking.driver.name} /> : null}

        {booking.route ? (
          <Card className="gap-2">
            <Label>{t('Suggested route')}</Label>
            <Text className="text-sm text-muted">{booking.route.stops.join(' → ')}</Text>
          </Card>
        ) : null}

        {booking.tour ? (
          <Card className="gap-2">
            <Label>{t('Tour · back by {time}', { time: booking.tour.cutoffTime })}</Label>
            <Text className="text-sm text-muted">{booking.destinationName}</Text>
          </Card>
        ) : null}

        {canRefundTo || charterCancel ? (
          <Card className="gap-3">
            <Label>{t('If you cancel')}</Label>
            {charterCancel ? (
              <Text className="text-sm text-muted">
                {charterCancel.late
                  ? t('Your driver is late, so cancelling is free: you get everything back.')
                  : charterCancel.free
                  ? t('Free cancellation until {when}: you get everything back.', { when: pickupTimeLabel(charterCancel.freeUntil) })
                  : t('Cancelling now: your driver keeps {driver} and Kadao keeps its {kadao} fee. The rest goes back to you.', { driver: pesoExact(charterCancel.driverFee), kadao: pesoExact(charterCancel.kadaoKeeps) })}
              </Text>
            ) : null}
            {canRefundTo ? (
              <>
                <Text className="text-sm">{t('Send the refund to')}</Text>
                <Segmented value={refundToCredit ? 'credit' : 'method'} onChange={(to) => setRefundToCredit(to === 'credit')}
                  options={[{ id: 'method', label: booking.payment?.method === 'maya' ? 'Maya' : 'GCash' }, { id: 'credit', label: t('Kadao credit') }]} />
              </>
            ) : null}
          </Card>
        ) : null}

        {booking.myReports.map((report) => (
          <Card key={report.category} className="gap-1">
            <Text weight="bold">{t('Your report: {what}', { what: t(report.categoryLabel) })}</Text>
            <Text className="text-sm text-muted">
              {report.status === 'open' ? t('Kadao is looking into it. You will get a notification when it is reviewed.') : report.reply ?? t('Kadao reviewed your report and closed it.')}
            </Text>
          </Card>
        ))}
        {booking.canReport ? (
          <TextButton title={booking.myReports.length > 0 ? t("Report another problem") : t("Report a problem")} tone="muted" icon={<Flag size={14} color={colors.muted} />} onPress={() => router.push({ pathname: '/tourist/report/[bookingId]', params: { bookingId } })} />
        ) : null}
      </Box>

      <ConfirmDialog
        open={confirmCancel}
        tone="danger"
        icon={<Icon as={XCircle} size="xl" className="text-danger" />}
        title={charterCancel && !charterCancel.free ? t('Cancel this ride?') : 'Cancel this booking?'}
        message={[
          charterCancel && !charterCancel.free
            ? t("{amount} is kept (your driver's part and Kadao's fee); the rest is refunded.", { amount: pesoExact(charterCancel.kept) })
            : null,
          refundToCredit || booking.payment?.method === 'credit'
            ? t('Any eligible refund goes to your Kadao credit.')
            : booking.payment?.creditApplied
              ? t('Any eligible refund goes back to your original payment method and Kadao credit according to how you paid.')
              : t('Any eligible refund goes back to your original payment method.'),
        ].filter(Boolean).join(' ')}
        confirmLabel={charterCancel && !charterCancel.free ? t('Cancel ride') : 'Cancel booking'}
        loading={cancelling}
        onConfirm={() => void onCancel()}
        onClose={() => setConfirmCancel(false)}
      />
    </Screen>
  );
}

/** Live status pill: a pulsing dot and what is happening now. */
function LiveStrip({ status }: { status: string }) {
  const t = useT();
  const label = status === 'offering' ? 'Looking for a driver' : status === 'arrived' ? 'Driver is here' : status === 'accepted' ? 'Driver on the way' : 'Trip in progress';
  return (
    <Box className="flex-row items-center justify-center">
      <Box className="flex-row items-center gap-2 rounded-full bg-success-soft px-4 py-2">
        <LiveDot />
        <Text weight="bold" className="text-xs text-success">
          {t(label)}
        </Text>
      </Box>
    </Box>
  );
}

function LiveDot() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(withTiming(1, { duration: 1000 }), -1);
  }, [p]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - p.value), transform: [{ scale: 1 + p.value * 1.6 }] }));
  return (
    <Box className="h-2.5 w-2.5 items-center justify-center">
      <Animated.View style={[{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: colors.success }, ring]} />
      <Box className="h-2.5 w-2.5 rounded-full bg-success" />
    </Box>
  );
}

const STEPS = ['Paid', 'Finding', 'Coming', 'On the trip', 'Done'];
const STEP_OF: Record<string, number> = { pending_payment: 0, offering: 1, booked: 1, scheduled: 1, confirmed: 2, accepted: 2, in_progress: 3, completed: 4 };

/** Draft 17 — Post-Trip Rating (D-12). Once per trip; tips are cash only. */
function RateTrip({ bookingId, driverName }: { bookingId: Id<'bookings'>; driverName: string }) {
  const t = useT();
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
        <Label>{t("You rated this trip")}</Label>
        <StarRating value={existing.rating} />
      </Card>
    );
  }
  return (
    <Card className="gap-3">
      <Label>{t('How was your ride with {name}?', { name: driverName.split(' ')[0] ?? '' })}</Label>
      <StarRating value={rating} onChange={setRating} />
      <Input multiline maxLength={500} value={comment} onChangeText={setComment} placeholder={t("Anything to add? (optional)")} accessibilityLabel={t("Anything to add? (optional)")} />
      <Text className="text-xs text-faint">{t("Tips are given in cash to your driver.")}</Text>
      <ErrorText>{error}</ErrorText>
      <Button
        title={t("Send rating")}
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
  const t = useT();
  const content: Record<string, { Glyph: LucideIcon; tone: string; title: string; body: string }> = {
    pending_payment: { Glyph: CreditCard, tone: 'text-warning', title: 'Waiting for payment', body: 'Pay to send your ride to drivers.' },
    offering: {
      Glyph: Search,
      tone: 'text-primary',
      title: 'Finding your driver',
      body: 'Your trip is offered to drivers in turn. You get a notification when one accepts.',
    },
    booked: {
      Glyph: Search, tone: 'text-primary',
      title: 'Finding your driver',
      body: 'We are asking drivers for your ride now. You get a notification when one accepts, and a full refund if nobody can take it.',
    },
    confirmed: { Glyph: CheckCircle, tone: 'text-success', title: 'Driver assigned', body: 'Your driver picks you up at the time below. Show your ride QR to start.' },
    scheduled: { Glyph: CheckCircle, tone: 'text-success', title: 'Ride scheduled', body: "We'll find your driver before your pickup time." },
    accepted: { Glyph: CheckCircle, tone: 'text-success', title: 'Driver assigned', body: 'Your driver is on the way. Show your ride QR to start.' },
    arrived: { Glyph: CheckCircle, tone: 'text-success', title: 'Your driver has arrived', body: 'Show your ride QR to start.' },
    in_progress: { Glyph: CheckCircle, tone: 'text-primary', title: 'On your trip', body: 'Enjoy Bolinao! Use SOS if you need help.' },
    completed: { Glyph: CheckCircle, tone: 'text-success', title: 'Done', body: 'Thanks for riding with Kadao.' },
    cancelled: { Glyph: XCircle, tone: 'text-faint', title: 'Booking cancelled', body: 'Anything you paid went back to how you paid it, or to your Kadao credit if you chose that.' },
    no_show: { Glyph: XCircle, tone: 'text-danger', title: 'Marked as no-show', body: 'Contact the Kadao admin if this is wrong.' },
  };
  const c = content[status] ?? content.offering!;
  return (
    <MotionView entering={enterStep(0)} className="items-center gap-2 py-3">
      <GlassCard className="h-24 w-24 items-center justify-center rounded-full shadow-soft">
        {status === 'offering' || status === 'booked' ? <Spinner size="large" /> : <Icon as={c.Glyph} className={`h-10 w-10 ${c.tone}`} />}
      </GlassCard>
      <Text weight="extrabold" className="mt-2 text-2xl tracking-tight">
        {t(c.title)}
      </Text>
      <Text className="text-center text-sm text-muted">{t(c.body)}</Text>
    </MotionView>
  );
}
