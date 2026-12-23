import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { router } from 'expo-router';
import { Banknote, Clock, MapPin, Power, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';

import { Avatar, Badge, Button, Card, Chip, ErrorText, Input, Label, LargeTitleScreen, Loading, RatingPill, Screen, StatHero, Text } from '@/components/ui';
import { ContactButtons } from '@/features/booking/contact-buttons';
import { TripMap } from '@/features/booking/trip-map';
import { useSession } from '@/lib/auth';
import { errorMessage, peso, pesoExact } from '@/lib/format';
import { translate, useLanguage, useT, type Lang } from '@/lib/i18n';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';
import { whenLabel } from '@/lib/time';
import { dayText, TRIP_LABEL } from '@kadao/core';

import { useOnline } from '@/features/offline/outbox';
import { TripSteps } from '@/features/offline/trip-steps';
import { WaitingNote } from '@/features/offline/waiting-note';

import { useDriverHome, useDriverTracking } from './driver-runtime';
import { ExtrasControls } from './extras-controls';
import { whereAmI } from './here';
import { ChatButton } from '@/features/chat/chat-button';
import { useSubmit } from '@kadao/ui/use-submit';

type Overtime = { minutesPastCutoff: number; extraStop: string | null; amount: number; status: 'proposed' | 'confirmed' | 'declined' } | null;

/** A pending application or a suspension gets an explanation instead of the dashboard. */
export function DriverHomeScreen() {
  const account = useQuery(api.dispatch.driverAccount, {});
  const { signOut } = useSession();
  const t = useT();
  if (account === undefined) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (account && account.status === 'approved') return <DriverHome />;
  const copy =
    account?.status === 'pending'
      ? { title: t('Application under review'), body: t('The Kadao admin is checking your license and vehicle papers. You can receive bookings once you are approved.') }
      : account?.status === 'suspended'
        ? { title: t('Account suspended'), body: t('You cannot receive bookings while a report is reviewed. Contact Kadao support.') }
        : { title: t('Not available'), body: t('This driver account cannot receive bookings. Contact Kadao support.') };
  return (
    <Screen className="px-6">
      <Text weight="extrabold" className="mt-24 text-2xl">
        {copy.title}
      </Text>
      {account ? (
        <Text className="mt-1 text-sm text-muted">
          {account.name} · {account.plate}
        </Text>
      ) : null}
      <Text className="mt-3 text-muted">{copy.body}</Text>
      {account === null || account.status === 'rejected' ? <Button title={t('Fill in the driver form')} className="mt-8" onPress={() => router.push('/partner/driver')} /> : null}
      <Button title={t('Sign out')} variant="outline" className="mt-3" onPress={() => void forgetThisPhone().then(signOut).then(() => router.replace('/sign-in'))} />
    </Screen>
  );
}

/** D-07: add time past the cutoff (optionally one more stop). The tourist must confirm it in their app. */
function OvertimeControls({ bookingId, overtime, cutoff }: { bookingId: Id<'bookings'>; overtime: Overtime; cutoff: string }) {
  const propose = useMutation(api.tours.proposeOvertime);
  const t = useT();
  const [minutes, setMinutes] = useState(60);
  const [stop, setStop] = useState('');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (overtime?.status === 'confirmed') {
    return (
      <View className="rounded-2xl bg-primary-soft p-3">
        <Text weight="bold" className="text-primary">
          {t('Overtime confirmed: {minutes} min · {amount} cash', { minutes: overtime.minutesPastCutoff, amount: pesoExact(overtime.amount) })}
        </Text>
      </View>
    );
  }
  if (overtime?.status === 'proposed' && !open) {
    return (
      <View className="gap-1 rounded-2xl bg-warning-soft p-3">
        <Text weight="bold" className="text-warning">
          {t('Waiting for the tourist to confirm {amount}', { amount: pesoExact(overtime.amount) })}
        </Text>
        <Text className="text-xs text-muted">{t('Do not add the time until they confirm in their app.')}</Text>
      </View>
    );
  }
  if (!open) {
    return (
      <View className="gap-2">
        {overtime?.status === 'declined' ? <Text className="text-xs text-danger">{t('The tourist declined the extra time. Finish by {cutoff}.', { cutoff })}</Text> : null}
        <Button title={t('Add time / one more stop')} variant="outline" icon={<Clock size={16} color={colors.ink} />} onPress={() => setOpen(true)} />
      </View>
    );
  }
  return (
    <View className="gap-3 rounded-2xl border border-line p-3">
      <Label>{t('Minutes past {cutoff}', { cutoff })}</Label>
      <View className="flex-row flex-wrap gap-2">
        {[30, 60, 90, 120].map((m) => (
          <Chip key={m} label={`${m} min`} selected={m === minutes} onPress={() => setMinutes(m)} />
        ))}
      </View>
      <Input icon={<MapPin size={18} color={colors.faint} />} placeholder={t('Extra stop (optional)')} value={stop} onChangeText={setStop} maxLength={80} />
      <ErrorText>{error}</ErrorText>
      <View className="flex-row gap-2">
        <Button title={t('Cancel')} variant="ghost" className="flex-1" onPress={() => setOpen(false)} />
        <Button
          title={t('Ask the tourist')}
          className="flex-1"
          loading={pending}
          onPress={() => {
            setPending(true);
            setError(null);
            propose({ bookingId, minutesPastCutoff: minutes, extraStop: stop.trim() || null })
              .then(() => setOpen(false))
              .catch((e: unknown) => setError(errorMessage(e)))
              .finally(() => setPending(false));
          }}
        />
      </View>
    </View>
  );
}

/** Draft 09 — Driver Dashboard, adapted to rotation: one offer at a time, queue position, skips. */
function DriverHome() {
  const home = useDriverHome();
  const me = useProfile()?._id;
  const online = useOnline();
  const goOnline = useMutation(api.dispatch.goOnline);
  const checkOut = useMutation(api.dispatch.checkOut);
  const cancelTrip = useMutation(api.dispatch.cancelTrip);
  const markArrived = useMutation(api.dispatch.markArrived);
  const markNoShow = useMutation(api.dispatch.markNoShow);
  const t = useT();
  const { lang } = useLanguage();
  const { state: tracking, ask: askLocation } = useDriverTracking();
  const details = useQuery(api.me.details, {});

  const { busy, error, run } = useSubmit(errorMessage);


  if (home === null) {
    return <Screen className="px-6"><Text className="mt-8 text-base text-muted">{t('Driver bookings are not open yet.')}</Text></Screen>;
  }
  if (!home || !me) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  const { driver, trip } = home;

  return (
    <LargeTitleScreen title={t('Duty')}>
      {papersNotice(home.papers, lang) ? (
        <View className={`mx-6 mb-4 rounded-2xl p-4 ${papersNotice(home.papers, lang)!.urgent ? 'bg-danger-soft' : 'bg-warning-soft'}`}>
          <Text weight="semibold" className={papersNotice(home.papers, lang)!.urgent ? 'text-danger' : ''}>{papersNotice(home.papers, lang)!.text}</Text>
        </View>
      ) : null}

      <View className="mx-6 mt-2 flex-row items-center gap-3 rounded-card border border-line bg-white p-4">
        <Avatar name={driver.name} photoUrl={details?.photoUrl} size={48} />
        <View className="flex-1 gap-1">
          <Text weight="extrabold" className="text-xl">
            {driver.name}
          </Text>
          <Text className="text-xs text-muted">
            {driver.plate} • {driver.vehicleDescription}
          </Text>
          <View className="flex-row items-center gap-2">
            <RatingPill value={driver.rating} />
            <Badge label={t('Verified Driver')} icon={<ShieldCheck size={10} color={colors.primary} />} />
          </View>
        </View>
      </View>

      <View className="mt-4 gap-4 px-6">
        <ErrorText>{error}</ErrorText>
        <WaitingNote owner={me} />

        {trip ? (
          <Card className="gap-4 border-primary">
            <View className="flex-row items-center justify-between">
              <Label>{trip.status === 'in_progress' ? t('On trip') : t('Pick up your passenger')}</Label>
              <Badge label={trip.kind === 'tour' ? t('Tour') : t('Ride')} />
            </View>
            <View className="gap-1">
              <Text weight="bold" className="text-lg">
                {trip.touristFirstName} · {trip.pickup}
              </Text>
              <View className="flex-row items-center gap-2">
                <MapPin size={14} color={colors.danger} />
                <Text weight="semibold">{trip.destinationName}</Text>
              </View>
              {trip.route ? <Text className="text-sm text-muted">{t('Stops')}: {trip.route.stops.join(' → ')}</Text> : null}
            </View>
            <ContactButtons phone={trip.touristPhone} who={trip.touristFirstName} />
            <ChatButton thread={{ kind: 'ride', id: trip.bookingId }} label={t('Message {name}', { name: trip.touristFirstName })} />
            {trip.status === 'accepted' ? (
              trip.arrivedAt !== null
                ? <Text className="text-sm text-success" weight="bold">{t('{name} was told you arrived.', { name: trip.touristFirstName })}</Text>
                : <Button title={t('Arrived at pickup')} variant="outline" icon={<MapPin size={16} color={colors.ink} />} loading={busy === 'arrived'} disabled={!online}
                    onPress={() => void run('arrived', () => markArrived({ bookingId: trip.bookingId }))} />
            ) : null}
            {tracking === 'on' ? <Text className="text-xs text-muted">{t('Your passenger sees your location, also with the screen off, until the ride ends.')}</Text>
              : tracking === 'foreground_only' ? <Text className="text-xs text-warning">{t('Allow location “All the time” for Kadao in your phone settings, so your passenger sees you while you use Maps. Until then, keep Kadao open.')}</Text>
              : tracking === 'denied' ? <Text className="text-xs text-danger">{t('Allow location for Kadao in your phone settings so your passenger can see you coming.')}</Text>
              : tracking === 'not_asked' ? <Text className="text-xs text-warning">{t('Your passenger cannot see you coming yet.')}</Text>
              : null}
            {tracking === 'not_asked' ? <Button title={t('Share my location')} variant="outline" onPress={askLocation} />
              : tracking === 'denied' || tracking === 'foreground_only' ? <Button title={t('Open phone settings')} variant="outline" onPress={() => void Linking.openSettings().catch(() => undefined)} />
              : null}
            <View className="flex-row items-center gap-3 rounded-2xl bg-success-soft p-3">
              <Banknote size={20} color={colors.success} />
              <Text weight="bold" className="flex-1 text-success">
                {trip.cashDue > 0 ? t('Collect {amount} cash at the end', { amount: pesoExact(trip.cashDue) }) : t('Paid online: collect no cash. Kadao pays your share weekly.')}
              </Text>
            </View>
            <TripMap key={trip.bookingId} bookingId={trip.bookingId} role="driver" autoSharing={tracking === 'on'} />
            {trip.kind === 'tour' && trip.status === 'in_progress' ? <OvertimeControls bookingId={trip.bookingId} overtime={trip.overtime} cutoff={trip.tour?.cutoffTime ?? ''} /> : null}
            {trip.charter && trip.extraRates && trip.status === 'in_progress' && trip.charter.tripType !== 'one_way'
              ? <ExtrasControls key={`extras-${trip.bookingId}`} bookingId={trip.bookingId} tripType={trip.charter.tripType} extras={trip.extras} rates={trip.extraRates} /> : null}
            {trip.status === 'accepted' ? (
              <>
                <TripSteps key={trip.bookingId} owner={me} trip={trip} />
                {online ? null : <Text className="text-xs text-muted">{t('The buttons below need signal.')}</Text>}
                <Button
                  title={t('Passenger did not show')}
                  variant="outline"
                  loading={busy === 'no_show'}
                  disabled={!online}
                  onPress={() =>
                    Alert.alert(t('Passenger did not show?'), t('Call or message them first. You can do this at the pickup, {minutes} minutes after the pickup time. Kadao checks your location and closes the trip.', { minutes: home.noShowWaitMinutes }), [
                      { text: t('Keep waiting'), style: 'cancel' },
                      { text: t('They did not show'), style: 'destructive', onPress: () => void run('no_show', async () => {
                        const here = await whereAmI();
                        if (typeof here === 'string') throw new ConvexError({ code: here === 'denied' ? 'location_denied' : 'invalid_trip_location' });
                        await markNoShow({ bookingId: trip.bookingId, ...here });
                      }) },
                    ])
                  }
                />
                <Button
                  title={t("I can't make this pickup")}
                  variant="ghost"
                  loading={busy === 'cancel'}
                  disabled={!online}
                  onPress={() =>
                    Alert.alert(t('Give this trip back?'), t('It goes to another driver and counts as a cancel on your record. Go online again for your next trip.'), [
                      { text: t('Keep the trip'), style: 'cancel' },
                      { text: t('Give it back'), style: 'destructive', onPress: () => void run('cancel', () => cancelTrip({ bookingId: trip.bookingId })) },
                    ])
                  }
                />
              </>
            ) : (
              <TripSteps key={trip.bookingId} owner={me} trip={trip} />
            )}
          </Card>
        ) : (
          <Card className="gap-3">
            <Label>{t('Duty status')}</Label>
            <View className="flex-row items-center gap-3">
              <View className={home.checkedIn ? 'h-3 w-3 rounded-full bg-success' : 'h-3 w-3 rounded-full bg-faint'} />
              <Text weight="extrabold" className="text-xl">
                {home.checkedIn ? t('You are online') : t('You are offline')}
              </Text>
            </View>
            {home.checkedIn ? (
              <>
                <View className="flex-row gap-3">
                  <Stat label={t('Ride turn')} value={home.position.ride ? t('#{n} of {total}', { n: home.position.ride, total: home.lineLength }) : '—'} />
                  <Stat label={t('Tour turn')} value={home.position.tour ? `#${home.position.tour}` : '—'} />
                  <Stat label={t('Free skips')} value={String(home.skipsLeft)} />
                </View>
                <Text className="text-sm text-muted">{t('Ride offers arrive here in turn — no need to refresh. Booked rides still reach you when you are offline.')}</Text>
                <Button title={t('Go offline')} variant="outline" icon={<Power size={16} color={colors.ink} />} loading={busy === 'out'} disabled={!online} onPress={() => void run('out', () => checkOut({}))} />
              </>
            ) : (
              <>
                <Text className="text-sm text-muted">{t('Go online when you are ready to drive. Rides due soon are offered to online drivers in turn; booked rides reach you either way.')}</Text>
                <Button title={t('Go online')} icon={<Power size={16} color={colors.white} />} loading={busy === 'in'} disabled={busy !== null || !online} onPress={() => void run('in', () => goOnline({}))} />
              </>
            )}
          </Card>
        )}

        {home.upcoming.length > 0 ? (
          <Card className="gap-3">
            <Label>{t('Booked rides')}</Label>
            {home.upcoming.map((r) => (
              <View key={r.bookingId} className="gap-2 rounded-2xl bg-cream p-3">
                <Text weight="bold">{r.charter?.pickupAt ? whenLabel(r.charter.pickupAt) : t('Booked')} · {r.charter ? t(TRIP_LABEL[r.charter.tripType]) : t('Ride')}</Text>
                <Text className="text-sm text-muted">{r.touristFirstName} · {r.pickup}{r.destinationName ? ` → ${r.destinationName}` : ''}</Text>
                <Text className="text-xs text-muted">{t('Kadao pays you {amount}. An hour before pickup it becomes your current trip.', { amount: pesoExact(r.feeShare) })}</Text>
                <ChatButton thread={{ kind: 'ride', id: r.bookingId }} label={t('Message {name}', { name: r.touristFirstName })} />
                <Button title={t('Give back')} variant="ghost" loading={busy === `give-${r.bookingId}`}
                  onPress={() => Alert.alert(t('Give this booked ride back?'), t('It is offered to other drivers. More than 24 hours before pickup it does not count against you; later it counts as a cancel.'), [
                    { text: t('Keep it'), style: 'cancel' },
                    { text: t('Give it back'), style: 'destructive', onPress: () => void run(`give-${r.bookingId}`, () => cancelTrip({ bookingId: r.bookingId })) },
                  ])} />
              </View>
            ))}
          </Card>
        ) : null}

        <StatHero label={t('Your pay today')} value={pesoExact(home.today.feeShare)} Icon={Banknote} stats={[
          { label: t('Trips completed'), value: String(home.today.trips) },
          { label: t('Cash collected'), value: peso(home.today.cashFares) },
        ]} />
        <Text className="text-xs text-muted">{t('Kadao pays what it owes you every Monday for the week before.')}</Text>
        <Button title={t('Earnings and pay')} variant="outline" icon={<Banknote size={18} color={colors.ink} />} onPress={() => router.navigate('/driver/earnings')} />

      </View>
    </LargeTitleScreen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 rounded-2xl bg-cream p-3">
      <Label>{label}</Label>
      {/* One line: three tiles share a phone's width, so a long amount shrinks instead of wrapping. */}
      <Text weight="extrabold" className="mt-1 text-lg" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
      </Text>
    </View>
  );
}

/** R-07: what to tell the driver about their license and OR/CR, or null when nothing is due soon. */
function papersNotice(p: { state: "missing" | "valid" | "expiring" | "expired"; first: { paper: "license" | "registration"; expiresOn: string; daysLeft: number } | null }, lang: Lang) {
  const t = (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars);
  const paper = p.first ? (p.first.paper === "license" ? t("driver's license") : t("vehicle OR/CR")) : "";
  if (p.state === "expired") return { urgent: true, text: t("Your {paper} expired on {date}. You won't get offers until you show the renewed {paper} to Kadao.", { paper, date: dayText(p.first!.expiresOn, true) }) };
  if (p.state === "expiring") {
    const when = p.first!.daysLeft === 0 ? t("today") : p.first!.daysLeft === 1 ? t("tomorrow") : t("in {days} days", { days: p.first!.daysLeft });
    return { urgent: false, text: t("Your {paper} expires {when} ({date}). Renew it and show it to Kadao to keep getting offers.", { paper, when, date: dayText(p.first!.expiresOn, true) }) };
  }
  return null;
}
