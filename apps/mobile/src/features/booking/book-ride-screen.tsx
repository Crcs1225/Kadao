import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { TRIP_LABEL, VEHICLE_LABEL, VEHICLE_TYPES, type TripType, type VehicleType } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { CircleDot, Map as MapIcon, MapPin } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { Button, Card, Chip, DayPicker, Header, Input, Label, Screen, SearchBar, SelectRow, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { errorMessage, messageForCode, pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';
import { manilaAt, manilaToday } from '@/lib/time';

import { FareBreakdown } from './fare-breakdown';
import { useT } from '@/lib/i18n';

const TRIPS: { value: TripType; hint: string }[] = [
  { value: 'one_way', hint: 'Pickup to drop-off' },
  { value: 'two_way', hint: 'There and back, same driver' },
  { value: 'half_day', hint: 'By the hours' },
  { value: 'whole_day', hint: 'All day' },
];
const HOURS = Array.from({ length: 13 }, (_, i) => i + 6); // 6 AM to 6 PM
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'AM' : 'PM'}`;

/**
 * Book a private charter (decided 2026-12-07): a vehicle for you only at Kadao's set price per km,
 * or by the half or whole day, paid online before the ride and booked ahead.
 * `to`: a place preselected from a deep link or the home screen. `trip` and `route`: a suggested route (a former tour
 * package, decided 2026-12-11) booked as a half-day or whole-day ride.
 */
export function BookRideScreen({ to: preselected, trip: presetTrip, route: routeParam }: { to?: string; trip?: TripType; route?: string }) {
  const t = useT();
  const { tenantSlug } = useTenant();
  const [vehicle, setVehicle] = useState<VehicleType>('tricycle');
  const [trip, setTrip] = useState<TripType>(presetTrip && TRIPS.some((x) => x.value === presetTrip) ? presetTrip : 'one_way');
  const [fromId, setFrom] = useState('terminal');
  const [toId, setTo] = useState<string | null>(preselected ?? null);
  const [picking, setPicking] = useState<'from' | 'to'>(presetTrip === 'half_day' || presetTrip === 'whole_day' ? 'from' : 'to');
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState<number | null>(null);
  const [returnHour, setReturnHour] = useState<number | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  // The screen's own "now", captured once (renders must not read the clock).
  const [openedAt] = useState(() => Date.now());

  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const canBook = launch?.services.rides === true && launch.settingsReady && (launch.faresReady || launch.demoPaymentsAvailable);
  const rates = useQuery(api.rideRates.current, canBook ? { tenantSlug } : 'skip');
  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug });
  const routes = useQuery(api.catalog.tours, canBook && routeParam ? { tenantSlug } : 'skip');
  const route = trip === 'half_day' || trip === 'whole_day' ? routes?.find((r) => r._id === routeParam) ?? null : null;
  const from = places?.find((p) => p.id === fromId);
  const to = places?.find((p) => p.id === toId);
  const needsDropoff = trip === 'one_way' || trip === 'two_way';
  const validRoute = !!from && (!needsDropoff || (!!to && from.id !== to.id));
  const quote = useQuery(api.rideRates.quote, canBook && validRoute ? { tenantSlug, vehicle, tripType: trip, from: from.id, ...(needsDropoff ? { to: to!.id } : {}) } : 'skip');
  const priced = quote && !('unavailable' in quote) ? quote : null;

  const card = rates?.card;
  const minLead = card?.minLeadMinutes ?? 120;
  const dateOf = (d: number) => manilaToday(manilaAt(d, 12, openedAt));
  const days = Array.from({ length: card?.bookAheadDays ?? 7 }, (_, i) => i);
  const pickupAt = hour === null ? NaN : manilaAt(day, hour, openedAt);
  const returnAt = returnHour === null ? NaN : manilaAt(day, returnHour, openedAt);
  const timeProblem = hour === null ? t('Choose a pickup time.')
    : pickupAt < openedAt + minLead * 60_000 ? t('Book at least {hours} h ahead.', { hours: Math.ceil(minLead / 60) })
    : trip === 'two_way' && (Number.isNaN(returnAt) || returnAt <= pickupAt) ? t('Choose a later time for the way back.')
    : null;
  // The driver calls or texts the tourist (decided 2026-12-08): ask for a mobile number if none is saved.
  const details = useQuery(api.me.details, {});
  const needsPhone = details !== undefined && details !== null && !details.phone;
  const [phone, setPhone] = useState('');
  // Drivers the tourist rode with before: they may ask for one, who is asked first (decided 2026-12-08).
  const pastDrivers = useQuery(api.bookings.pastDrivers, { vehicle });
  const [askFor, setAskFor] = useState<string | null>(null);
  const requested = pastDrivers?.find((d) => d.driverId === askFor);
  const savePhone = useMutation(api.me.setPhone);
  const phoneOk = !needsPhone || /^(\+639|09)\d{9}$/.test(phone.replace(/[\s()-]/g, ''));
  const ready = !!priced && !timeProblem && phoneOk;
  const createCharter = useKeyedMutation(api.bookings.createCharter);

  async function book() {
    if (!ready || !priced || !from || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      if (needsPhone) await savePhone({ phone });
      const bookingId = await createCharter({
        vehicle, tripType: trip, from: from.id, ...(needsDropoff && to ? { to: to.id } : {}),
        pickupAt, ...(trip === 'two_way' ? { returnAt } : {}),
        ...(requested ? { requestDriverId: requested.driverId } : {}),
        ...(route ? { routeId: route._id as Id<'tours'> } : {}),
        expected: { rateVersion: priced.rateVersion, settingsVersion: priced.settingsVersion, total: priced.total },
      });
      router.push({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (launch && !canBook) {
    return (
      <Screen header={<Header title={t('Book a private ride')} />}>
        <Text className="px-6 pt-6 text-base text-muted">{t('Ride bookings are not open yet.')}</Text>
      </Screen>
    );
  }

  const unavailable = quote && 'unavailable' in quote ? messageForCode(quote.unavailable ?? '') : null;
  return (
    <Screen
      header={<Header title={t("Book a private ride")} />}
      footer={
        <Box className="gap-2">
          {error ?? unavailable ? <Text className="text-sm text-danger">{error ?? unavailable}</Text> : null}
          {priced && timeProblem ? <Text className="text-sm text-muted">{timeProblem}</Text> : null}
          <Button title={priced ? t('Book · {amount}', { amount: pesoExact(priced.total) }) : needsDropoff ? t('Choose where to') : t('Choose the pickup')} disabled={!ready} loading={submitting} onPress={() => void book()} />
        </Box>
      }>
      <Box className="gap-6 px-6">
        <Text className="text-sm text-muted">{t("A driver and vehicle for you only, at Kadao's set price. Pay online before the ride; your driver takes no other passengers.")}</Text>
        {route ? (
          <Card className="gap-1 bg-primary-soft">
            <Box className="flex-row items-center gap-2"><MapIcon size={16} color={colors.primary} /><Text weight="bold">{t('Suggested route')}: {route.name}</Text></Box>
            <Text className="text-sm">{route.stopNames.join(' → ')}</Text>
            <Text className="text-xs text-muted">{t('Your driver gets these stops. You can change them with the driver on the day.')}</Text>
          </Card>
        ) : null}

        <Box>
          <Label className="mb-3">{t("Vehicle")}</Label>
          <Box className="flex-row flex-wrap gap-2">
            {VEHICLE_TYPES.map((type) => {
              const enabled = card?.vehicles[type].enabled ?? type === 'tricycle';
              return <Chip key={type} label={enabled ? t(VEHICLE_LABEL[type]) : `${t(VEHICLE_LABEL[type])} · ${t('Soon')}`} selected={vehicle === type} disabled={!enabled} onPress={() => setVehicle(type)} />;
            })}
          </Box>
        </Box>

        <Box>
          <Label className="mb-3">{t("Trip")}</Label>
          <Box className="flex-row flex-wrap gap-2">
            {TRIPS.map(({ value }) => <Chip key={value} label={t(TRIP_LABEL[value])} selected={trip === value} onPress={() => { setTrip(value); if (value === 'half_day' || value === 'whole_day') setPicking('from'); }} />)}
          </Box>
          <Text className="mt-2 text-xs text-muted">{t(TRIPS.find((x) => x.value === trip)!.hint)}</Text>
        </Box>

        <Card className="gap-3">
          <PlaceRow icon={<CircleDot size={18} color={colors.primary} />} label={from?.name ?? t('Pickup')} active={picking === 'from'} onPress={() => setPicking('from')} />
          {needsDropoff ? <PlaceRow icon={<MapPin size={18} color={colors.danger} />} label={to?.name ?? t('Where to?')} muted={!to} active={picking === 'to'} onPress={() => setPicking('to')} /> : null}
        </Card>

        <Box>
          <Label className="mb-3">{picking === 'from' || !needsDropoff ? t('Choose the pickup') : t('Choose where to')}</Label>
          {!places ? <ActivityIndicator color={colors.primary} /> : (
            <Box className="gap-2">
              <SearchBar placeholder={t('Search places')} value={placeQuery} onChangeText={setPlaceQuery} />
              {places.filter((p) => p.name.toLowerCase().includes(placeQuery.trim().toLowerCase())).map((p) => (
                <SelectRow key={p.id} title={p.name} selected={(picking === 'from' || !needsDropoff ? fromId : toId) === p.id} onPress={() => { (picking === 'from' || !needsDropoff ? setFrom : setTo)(p.id); setPlaceQuery(''); }} />
              ))}
            </Box>
          )}
        </Box>

        <Box>
          <Label className="mb-3">{t("Pickup day")}</Label>
          <DayPicker days={days.map(dateOf)} value={dateOf(day)} onChange={(date) => setDay(days.find((d) => dateOf(d) === date) ?? 0)} />
        </Box>

        <Box>
          <Label className="mb-3">{t("Pickup time")}</Label>
          <Box className="flex-row flex-wrap gap-2">
            {HOURS.map((h) => <Chip key={h} label={hourLabel(h)} selected={hour === h} disabled={manilaAt(day, h, openedAt) < openedAt + minLead * 60_000} onPress={() => setHour(h)} />)}
          </Box>
        </Box>

        {trip === 'two_way' ? (
          <Box>
            <Label className="mb-3">{t("Way back")}</Label>
            <Box className="flex-row flex-wrap gap-2">
              {HOURS.filter((h) => hour === null || h > hour).map((h) => <Chip key={h} label={hourLabel(h)} selected={returnHour === h} onPress={() => setReturnHour(h)} />)}
            </Box>
          </Box>
        ) : null}

        {pastDrivers && pastDrivers.length > 0 ? (
          <Box>
            <Label className="mb-3">{t("Driver")}</Label>
            <Box className="flex-row flex-wrap gap-2">
              <Chip label={t("Any available")} selected={!requested} onPress={() => setAskFor(null)} />
              {pastDrivers.map((d) => <Chip key={d.driverId} label={d.name} selected={requested?.driverId === d.driverId} onPress={() => setAskFor(d.driverId)} />)}
            </Box>
            <Text className="mt-2 text-xs text-muted">{requested ? t("{name} is asked first. If they can't make it, the next available driver takes your ride.", { name: requested.name }) : t('You can ask for a driver you rode with before.')}</Text>
          </Box>
        ) : null}

        {needsPhone ? (
          <Card className="gap-2">
            <Label>{t("Your mobile number")}</Label>
            <Input placeholder={t("09XX XXX XXXX")} keyboardType="phone-pad" autoComplete="tel" value={phone} onChangeText={setPhone} />
            <Text className="text-xs text-muted">{t("Your driver calls or texts you on it. It is shown to them only while your ride is on.")}</Text>
          </Card>
        ) : null}

        {priced ? (
          <Card>
            <Label className="mb-2">{t("Price")}</Label>
            <FareBreakdown prepaid fare={priced.fare} bookingFee={priced.bookingFee} total={priced.total} />
            {priced.terms.hours ? <Text className="mt-2 text-xs text-muted">{t('Includes {hours} h and {km} km.', { hours: priced.terms.hours, km: priced.terms.includedKm ?? 0 })}</Text> : null}
            {trip === 'two_way' && priced.terms.waitingFreeMinutes ? <Text className="mt-2 text-xs text-muted">{t('The driver waits up to {minutes} min free.', { minutes: priced.terms.waitingFreeMinutes })}</Text> : null}
          </Card>
        ) : null}
      </Box>
    </Screen>
  );
}

function PlaceRow({ icon, label, muted, active, onPress }: { icon: React.ReactNode; label: string; muted?: boolean; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className={cn('flex-row items-center gap-3 rounded-field px-4 py-4', active ? 'bg-primary-soft' : 'bg-cream')}>
      {icon}
      <Text weight={muted ? 'regular' : 'semibold'} className={cn('flex-1 text-base', muted && 'text-faint')}>{label}</Text>
    </Pressable>
  );
}
