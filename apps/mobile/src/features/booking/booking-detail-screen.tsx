import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CheckCircle, CreditCard, Flag, Search, Share2, ShieldCheck, Star, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, TextInput, View } from 'react-native';

import { Avatar, Badge, Button, Card, Chip, Header, Label, Loading, RatingPill, Screen, Text } from '@/components/ui';
import { shareSos, SOS_FALLBACK_ERROR } from '@/features/safety/sos';
import { ExtrasCard } from './extras-card';
import { OvertimeCard } from '@/features/tours/overtime-card';
import { errorMessage, pesoExact } from '@/lib/format';
import { pickupTimeLabel } from '@/lib/time';

import { ContactButtons } from './contact-buttons';
import { FareBreakdown } from './fare-breakdown';
import { LateDriverCard } from './late-driver-card';
import { TripMap } from './trip-map';
import { ChatButton } from '@/features/chat/chat-button';
import { useT } from '@/lib/i18n';

const demoPortrait = require('../../../assets/images/demo-driver.jpg');

/** Draft 05 — Booking Confirmation, plus the "finding your driver" state before it. Live via Convex. */
export function BookingDetailScreen({ bookingId }: { bookingId: Id<'bookings'> }) {
  const t = useT();
  const booking = useQuery(api.bookings.get, { bookingId });
  const cancel = useMutation(api.bookings.cancel);
  const askOtherDriver = useMutation(api.bookings.askOtherDriver);
  const [changing, setChanging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const [refundToCredit, setRefundToCredit] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const logSos = useMutation(api.safety.logSos);

  if (!booking) {
    return (
      <Screen header={<Header title={t("Booking Status")} />}>
        <Loading />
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
    }
  }

  // Booked ahead: the driver is confirmed first and only on the way near the pickup time.
  const ahead = booking.charter !== null && booking.pickupAt !== null && booking.pickupAt - openedAt > 60 * 60_000;
  // A booked ride with a driver can still be cancelled: free until 24 h before pickup, then partly kept.
  const charterCancel = booking.charterCancel;
  const canCancel = booking.status === 'pending_payment' || booking.status === 'offering' || charterCancel !== null;

  function confirmCancel() {
    if (!charterCancel || charterCancel.free) return void onCancel();
    Alert.alert(t('Cancel this ride?'), t("{amount} is kept (your driver's part and Kadao's fee); the rest is refunded.", { amount: pesoExact(charterCancel.kept) }), [
      { text: t('Keep the ride'), style: 'cancel' },
      { text: t('Cancel ride'), style: 'destructive', onPress: () => void onCancel() },
    ]);
  }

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
          <View className="gap-2">
            {message ? <Text className="text-sm text-muted">{message}</Text> : null}
            {booking.status === 'pending_payment' ? (
              <Button
                title={t('Pay {amount}', { amount: pesoExact(booking.quote.prepaid ? booking.quote.total : booking.quote.bookingFee + booking.quote.deposit) })}
                onPress={() => router.push({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } })}
              />
            ) : null}
            {booking.otherDriver?.allowed ? (
              <Button title={t("Ask for a different driver")} variant="outline" loading={changing} onPress={confirmOtherDriver} />
            ) : null}
            {charterCancel ? (
              <Text className="text-xs text-muted">
                {charterCancel.free
                  ? t('Free cancellation until {when}: you get everything back.', { when: pickupTimeLabel(charterCancel.freeUntil) })
                  : t('Cancelling now: your driver keeps {driver} and Kadao keeps its {kadao} fee. The rest goes back to you.', { driver: pesoExact(charterCancel.driverFee), kadao: pesoExact(charterCancel.kadaoKeeps) })}
              </Text>
            ) : null}
            {(booking.status === 'offering' || charterCancel) && (booking.payment?.method === 'gcash' || booking.payment?.method === 'maya') ? (
              <Chip
                label={refundToCredit ? t('Refund as Kadao credit') : t('Refund to my {method}', { method: booking.payment.method === 'maya' ? 'Maya' : 'GCash' })}
                selected={refundToCredit}
                onPress={() => setRefundToCredit(!refundToCredit)}
              />
            ) : null}
            <Button title={t("Cancel booking")} variant="outline" loading={cancelling} onPress={confirmCancel} />
          </View>
        ) : (
          <Button title={t("Back to Home")} variant="secondary" onPress={() => router.replace('/tourist')} />
        )
      }>
      <View className="gap-5 px-6">
        <StatusHero status={booking.dispatchScheduled ? 'scheduled' : booking.status === 'offering' && booking.charter ? 'booked' : booking.status === 'accepted' && ahead ? 'confirmed' : booking.status} />

        {booking.overtime?.status === 'proposed' && booking.status === 'in_progress' ? <OvertimeCard key={booking.overtime.proposedAt} bookingId={bookingId} overtime={booking.overtime} cutoff={booking.tour?.cutoffTime ?? ''} /> : null}
        {booking.extras?.status === 'proposed' && booking.status === 'in_progress' ? <ExtrasCard key={booking.extras.proposedAt} bookingId={bookingId} extras={booking.extras} /> : null}

        {booking.status === 'accepted' && booking.arrivedAt !== null ? (
          <Card className="gap-1 border-success bg-success-soft">
            <View className="flex-row items-center gap-2">
              <CheckCircle size={18} color={colors.success} />
              <Text accessibilityRole="alert" weight="extrabold" className="text-base">{t("Your driver has arrived")}</Text>
            </View>
            <Text className="text-sm">{t('{name} is waiting at {place}. Show your trip code to start the ride.', { name: booking.driver?.name.split(/\s+/)[0] ?? t('Your driver'), place: booking.pickup })}</Text>
          </Card>
        ) : null}

        {booking.driver ? (
          <Card className="gap-3">
          <View className="flex-row items-center gap-4">
            <DriverPortrait driver={booking.driver} />
            <View className="flex-1 gap-1">
              <Text weight="bold" className="text-base">
                {booking.driver.name}
              </Text>
              {booking.driver.demoPortrait && !booking.driver.photoUrl ? <Text className="text-xs text-muted">{t("Demo portrait")}</Text> : null}
              <Badge label={t("Kadao Verified")} icon={<ShieldCheck size={10} color={colors.primary} />} />
              <Text className="text-xs text-muted">
                {booking.driver.vehicleDescription} • {booking.driver.plate}
              </Text>
            </View>
            <RatingPill value={booking.driver.rating} count={booking.driver.tripCount} />
          </View>
          {booking.status === 'accepted' || booking.status === 'in_progress'
            ? <ContactButtons phone={booking.driver.phone} who={booking.driver.name.split(/\s+/)[0] ?? t('Your driver')} /> : null}
          {booking.status !== 'cancelled' ? <ChatButton thread={{ kind: 'ride', id: bookingId }} label={t('Message {name}', { name: booking.driver.name.split(/\s+/)[0] ?? '' })} className="mt-3" /> : null}
          </Card>
        ) : null}

        {(booking.status === 'accepted' && !ahead) || booking.status === 'in_progress' ? <TripMap key={bookingId} bookingId={bookingId} role="passenger" /> : null}

        <Card className="items-center gap-1">
          <Label>{t("Trip code — show this to your driver")}</Label>
          <Text weight="extrabold" className="mt-1 text-4xl tracking-widest text-primary">
            {booking.tripCode}
          </Text>
        </Card>

        <Card className="gap-3">
          <Detail label={t("Pickup Location")} value={booking.pickup} />
          {booking.pickupAt != null ? <Detail label={t("Pickup Time")} value={pickupTimeLabel(booking.pickupAt)} /> : null}
          <Detail label={t("Destination")} value={booking.destinationName} />
        </Card>

        {booking.status === 'accepted' && booking.driverLateAt !== null ? <LateDriverCard bookingId={bookingId} lateAt={booking.driverLateAt} /> : null}

        {booking.status === 'accepted' || booking.status === 'in_progress' ? (
          <Button
            title={t("SOS · share my location")}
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
            <Label>{t('Tour · back by {time}', { time: booking.tour.cutoffTime })}</Label>
            <Text className="text-sm text-muted">{booking.destinationName}</Text>
          </Card>
        ) : null}

        <Card>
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
            <View className="mt-3 flex-row items-center gap-2 rounded-2xl bg-success-soft p-3">
              <CreditCard size={16} color={colors.success} />
              <Text className="flex-1 text-xs text-success">
                {booking.payment.method === 'resort'
                  ? t('Pick-up booked and paid by your resort')
                  : `${booking.quote.prepaid ? t('Paid in full') : t('Booking fee paid')} · ${booking.payment.method === 'credit' ? t('Kadao credit') : booking.payment.method === 'gcash' ? 'GCash' : 'Maya'}`}{' '}
                · {t('ref')} {booking.payment.reference}
              </Text>
            </View>
          ) : null}
        </Card>

        {booking.myReport ? (
          <Card className="gap-1">
            <Text weight="bold">{t('Your report: {what}', { what: t(booking.myReport.categoryLabel) })}</Text>
            <Text className="text-sm text-muted">
              {booking.myReport.status === 'open' ? t('Kadao is looking into it. You will get a notification when it is reviewed.') : booking.myReport.reply ?? t('Kadao reviewed your report and closed it.')}
            </Text>
          </Card>
        ) : booking.canReport ? (
          <Pressable onPress={() => router.push({ pathname: '/tourist/report/[bookingId]', params: { bookingId } })} className="flex-row items-center justify-center gap-2 py-2">
            <Flag size={14} color={colors.muted} />
            <Text weight="semibold" className="text-sm text-muted">
              {t("Report a problem")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Screen>
  );
}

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
        <Stars value={existing.rating} />
      </Card>
    );
  }
  return (
    <Card className="gap-3">
      <Label>{t('How was your ride with {name}?', { name: driverName.split(' ')[0] ?? '' })}</Label>
      <Stars value={rating} onChange={setRating} />
      <TextInput
        multiline
        maxLength={500}
        value={comment}
        onChangeText={setComment}
        placeholder={t("Anything to add? (optional)")}
        placeholderTextColor={colors.faint}
        className="min-h-20 rounded-field bg-cream p-4 font-sans text-base text-ink"
        textAlignVertical="top"
      />
      <Text className="text-xs text-faint">{t("Tips are given in cash to your driver.")}</Text>
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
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
  const t = useT();
  const content: Record<string, { icon: React.ReactNode; title: string; body: string }> = {
    pending_payment: { icon: <CreditCard size={36} color={colors.warning} />, title: 'Waiting for payment', body: 'Pay to send your ride to drivers.' },
    offering: {
      icon: <Search size={36} color={colors.primary} />,
      title: 'Finding your driver',
      body: 'Your trip is offered to drivers in turn. You get a notification when one accepts.',
    },
    booked: {
      icon: <Search size={36} color={colors.primary} />,
      title: 'Finding your driver',
      body: 'We are asking drivers for your ride now. You get a notification when one accepts, and a full refund if nobody can take it.',
    },
    confirmed: { icon: <CheckCircle size={36} color={colors.success} />, title: 'Driver confirmed', body: 'Your driver picks you up at the time below. Show your trip code to start.' },
    scheduled: { icon: <CheckCircle size={36} color={colors.success} />, title: 'Ride scheduled', body: "We'll find your driver before your pickup time." },
    accepted: { icon: <CheckCircle size={36} color={colors.success} />, title: 'Driver assigned', body: 'Your driver is on the way. Show your trip code to start.' },
    in_progress: { icon: <CheckCircle size={36} color={colors.primary} />, title: 'On your trip', body: 'Enjoy Bolinao! Use SOS if you need help.' },
    completed: { icon: <CheckCircle size={36} color={colors.success} />, title: 'Trip completed', body: 'Thanks for riding with Kadao.' },
    cancelled: { icon: <XCircle size={36} color={colors.faint} />, title: 'Booking cancelled', body: 'Anything you paid went back to how you paid it, or to your Kadao credit if you chose that.' },
    no_show: { icon: <XCircle size={36} color={colors.danger} />, title: 'Marked as no-show', body: 'Contact the Kadao admin if this is wrong.' },
  };
  const c = content[status] ?? content.offering!;
  return (
    <View className="items-center gap-2 py-4">
      <View className="h-20 w-20 items-center justify-center rounded-full bg-white shadow-soft">{c.icon}</View>
      <Text weight="extrabold" className="mt-2 text-2xl tracking-tight">
        {t(c.title)}
      </Text>
      <Text className="text-center text-sm text-muted">{t(c.body)}</Text>
      {status === 'offering' || status === 'booked' ? <ActivityIndicator className="mt-2" color={colors.primary} /> : null}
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
