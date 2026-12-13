import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { DEFAULT_RATE_CARD, MAX_CHARTER_RETURN_HOURS, OPS_DEFAULTS, TRIP_LABEL, VEHICLE_LABEL, VEHICLE_TYPES, type LandVehicle, type TripType, type VehicleType } from '@kadao/core';
import { useMutation, useQuery } from 'convex/react';
import { router, useFocusEffect } from 'expo-router';
import { ArrowLeftRight, ArrowRight, CalendarDays, Ship, CarFront, ChevronDown, ChevronRight, CircleDot, Clock3, Sun, Map as MapIcon, MapPin, ReceiptText, Route, UserRound, type LucideIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { HStack, Icon, Pressable, Spinner, VStack } from '@/components/ui/gluestack';

import { DateCalendarField } from '@/components/date-calendar';
import { Button, Chip, EmptyState, ErrorText, Header, Label, LabeledInput, ListSkeleton, OptionRow, Screen, SearchBar, SectionCard, SelectRow, Text, TextButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { useSubmit } from '@kadao/ui/use-submit';
import { errorMessage, messageForCode, pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';
import { clockLabel, manilaToday } from '@/lib/time';

import { FareBreakdown } from './fare-breakdown';
import { useT } from '@/lib/i18n';

const TRIPS: { value: TripType; hint: string; Glyph: LucideIcon }[] = [
  { value: 'one_way', hint: 'Pickup to drop-off', Glyph: ArrowRight },
  { value: 'two_way', hint: 'There and back, same driver', Glyph: ArrowLeftRight },
  { value: 'half_day', hint: 'By the hours', Glyph: Clock3 },
  { value: 'whole_day', hint: 'All day', Glyph: Sun },
];
const PLACE_PAGE = 6;
const MINUTE = 60_000;
const DAY = 86_400_000;
const MANILA_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const CLOCK_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const pad = (part: number) => String(part).padStart(2, '0');
const rideTime = (day: string, time: string) => CLOCK_PATTERN.test(time) ? Date.parse(`${day}T${time}:00+08:00`) : NaN;

/**
 * Book a private charter (decided 2026-12-07): a vehicle for you only at Kadao's set price per km,
 * or by the half or whole day, paid online before the ride and booked ahead.
 * `to`: a place preselected from a deep link or the home screen. `trip` and `route`: a suggested route (a former tour
 * package, decided 2026-12-11) booked as a half-day or whole-day ride.
 * `boat`: a boat trip (decided 2026-12-13) to the spot `to` and back, or on the boat route `route`, from its landing at
 * its fixed price. Vehicle, trip and places are fixed then.
 */
export function BookRideScreen({ to: preselected, trip: presetTrip, route: routeParam, boat = false }: { to?: string; trip?: TripType; route?: string; boat?: boolean }) {
  const t = useT();
  const { tenantSlug } = useTenant();
  const [vehicleChoice, setVehicle] = useState<LandVehicle | null>(null);
  const [tripChoice, setTrip] = useState<TripType>(presetTrip && TRIPS.some((x) => x.value === presetTrip) ? presetTrip : 'one_way');
  const [fromId, setFrom] = useState('terminal');
  const [toId, setTo] = useState<string | null>(preselected ?? null);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [pickupDay, setPickupDay] = useState(manilaToday);
  const [pickupTime, setPickupTime] = useState('');
  const [returnTime, setReturnTime] = useState('');
  const [returnNextDay, setReturnNextDay] = useState<boolean>();
  const [activeTime, setActiveTime] = useState<'pickup' | 'return' | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeLimit, setPlaceLimit] = useState(PLACE_PAGE);
  const submit = useSubmit(errorMessage);
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []));

  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const canBook = launch?.services.rides === true && launch.settingsReady && (launch.faresReady || launch.demoPaymentsAvailable);
  const rates = useQuery(api.rideRates.current, canBook ? { tenantSlug } : 'skip');
  const card = rates?.card;
  const vehicleIsEnabled = (type: LandVehicle) => card?.vehicles[type].enabled ?? type === 'tricycle';
  const vehicle: VehicleType = boat ? 'boat' : vehicleChoice && vehicleIsEnabled(vehicleChoice)
    ? vehicleChoice
    : VEHICLE_TYPES.find(vehicleIsEnabled) ?? 'tricycle';
  const places = useQuery(api.catalog.ridePlacesForTenant, { tenantSlug });
  const routes = useQuery(api.catalog.tours, canBook && routeParam ? { tenantSlug } : 'skip');
  const boatSpot = useQuery(api.catalog.spot, boat && !routeParam && preselected ? { tenantSlug, slug: preselected } : 'skip');
  const boatRoute = boat && routeParam ? routes?.find((r) => r._id === routeParam) ?? null : null;
  // A boat goes from the landing to the spot and back, or for the route's hours.
  const trip: TripType = boat ? (boatRoute ? boatRoute.trip : 'two_way') : tripChoice;
  const boatOffer = boat ? (boatRoute ? boatRoute.boat : boatSpot?.boat) ?? null : null;
  const route = trip === 'half_day' || trip === 'whole_day' ? routes?.find((r) => r._id === routeParam) ?? null : null;
  const from = boat ? (boatOffer ? { id: 'boat', name: boatOffer.landing } : undefined) : places?.find((p) => p.id === fromId);
  const to = boat ? (boatSpot && !boatRoute ? { id: boatSpot.slug, name: boatSpot.name } : undefined) : places?.find((p) => p.id === toId);
  const needsDropoff = trip === 'one_way' || trip === 'two_way';
  const validRoute = !!from && (!needsDropoff || (!!to && from.id !== to.id));
  const quote = useQuery(api.rideRates.quote, canBook && validRoute ? {
    tenantSlug, vehicle, tripType: trip, from: from.id, ...(needsDropoff ? { to: to!.id } : {}),
    ...(boat && route ? { route: route._id as Id<'tours'> } : {}),
  } : 'skip');
  const priced = quote && !('unavailable' in quote) ? quote : null;

  const minLead = card?.minLeadMinutes ?? DEFAULT_RATE_CARD.minLeadMinutes;
  const bookAheadDays = card?.bookAheadDays ?? DEFAULT_RATE_CARD.bookAheadDays;
  const minPickupAt = now + minLead * MINUTE;
  const maxPickupAt = now + bookAheadDays * DAY;
  const firstDate = manilaToday(minPickupAt);
  const lastDate = manilaToday(maxPickupAt);
  const date = pickupDay < firstDate ? firstDate : pickupDay > lastDate ? lastDate : pickupDay;
  const pickupAt = rideTime(date, pickupTime);
  const returnGap = priced?.returnGapMinutes ?? OPS_DEFAULTS.queue.returnGapMinutes;
  const earliestReturn = pickupAt + returnGap * MINUTE;
  const latestReturn = pickupAt + MAX_CHARTER_RETURN_HOURS * 60 * MINUTE;
  const canReturnNextDay = Number.isFinite(latestReturn) && manilaToday(latestReturn) !== date;
  const returnMustBeNextDay = Number.isFinite(earliestReturn) && manilaToday(earliestReturn) !== date;
  const nextDay = canReturnNextDay && (returnMustBeNextDay || returnNextDay === true);
  const returnDay = nextDay ? manilaToday(rideTime(date, '00:00') + DAY) : date;
  const returnAt = rideTime(returnDay, returnTime);
  const timeProblem = !pickupTime ? t('Choose a pickup time.')
    : Number.isNaN(pickupAt) ? t('Enter a valid time in HH:MM format.')
    : pickupAt < minPickupAt ? t('Book at least {minutes} minutes ahead.', { minutes: minLead })
    : pickupAt > maxPickupAt ? t('Pick a time within {days} days.', { days: bookAheadDays })
    : trip === 'two_way' && !Number.isFinite(returnAt) ? t('Choose a later time for the way back.')
    : trip === 'two_way' && returnAt < earliestReturn ? t('Choose a return at least {minutes} minutes after pickup.', { minutes: returnGap })
    : trip === 'two_way' && returnAt > latestReturn ? t('Choose a return within {hours} hours of pickup.', { hours: MAX_CHARTER_RETURN_HOURS })
    : null;
  // The driver calls or texts the tourist (decided 2026-12-08): ask for a mobile number if none is saved.
  const details = useQuery(api.me.details, {});
  const needsPhone = details !== undefined && details !== null && !details.phone;
  const [phone, setPhone] = useState('');
  // Drivers the tourist rode with before: they may ask for one, who is asked first (decided 2026-12-08).
  const pastDrivers = useQuery(api.bookings.pastDrivers, canBook ? { vehicle } : 'skip');
  const [askFor, setAskFor] = useState<string | null>(null);
  const requested = pastDrivers?.find((d) => d.driverId === askFor);
  const savePhone = useMutation(api.me.setPhone);
  const phoneOk = !needsPhone || /^(\+639|09)\d{9}$/.test(phone.replace(/[\s()-]/g, ''));
  const ready = !!priced && !timeProblem && phoneOk;
  const createCharter = useKeyedMutation(api.bookings.createCharter);

  function choosePlace(field: 'from' | 'to' | null) {
    setPlaceQuery('');
    setPlaceLimit(PLACE_PAGE);
    setPicking(field);
  }

  async function book() {
    if (!ready || !priced || !from) return;
    const currentTime = Date.now();
    if (pickupAt < currentTime + minLead * MINUTE || pickupAt > currentTime + bookAheadDays * DAY) {
      setNow(currentTime);
      return;
    }
    await submit.run('book', async () => {
      if (needsPhone) await savePhone({ phone });
      const bookingId = await createCharter({
        vehicle, tripType: trip, from: from.id, ...(needsDropoff && to ? { to: to.id } : {}),
        pickupAt, ...(trip === 'two_way' ? { returnAt } : {}),
        ...(requested ? { requestDriverId: requested.driverId } : {}),
        ...(route ? { routeId: route._id as Id<'tours'> } : {}),
        expected: { rateVersion: priced.rateVersion, settingsVersion: priced.settingsVersion, total: priced.total },
      });
      router.push({ pathname: '/tourist/checkout/[bookingId]', params: { bookingId } });
    });
  }

  const title = t(boat ? 'Book a boat trip' : 'Book a private ride');
  const header = (
    <VStack className="w-full max-w-[640px] self-center">
      <Header title={title} />
    </VStack>
  );

  if (!launch) return <Screen header={header} className="px-6"><ListSkeleton /></Screen>;
  if (!canBook) {
    return <Screen header={header}>
      <EmptyState Icon={CarFront} title={t('Ride bookings are not open yet.')} />
    </Screen>;
  }
  // A link to a spot or route that is not (or no longer) marked for boats.
  if (boat && !boatOffer && (boatSpot !== undefined || routes !== undefined)) {
    return <Screen header={header}>
      <EmptyState Icon={Ship} title={t('Boat trips are not offered here.')} />
    </Screen>;
  }

  const unavailable = quote && 'unavailable' in quote ? messageForCode(quote.unavailable ?? '') : null;
  const matchingPlaces = places?.filter((place) =>
    (!needsDropoff || place.id !== (picking === 'from' ? toId : fromId)) &&
    place.name.toLowerCase().includes(placeQuery.trim().toLowerCase()));

  return (
    <Screen header={header} footer={
      <VStack className="w-full max-w-[592px] self-center gap-2">
        <ErrorText>{submit.error ?? unavailable}</ErrorText>
        {!validRoute ? <Text className="text-sm text-muted">{t(!from ? 'Choose the pickup' : 'Choose where to')}</Text> : null}
        {priced && timeProblem ? <Text className="text-sm text-muted">{timeProblem}</Text> : null}
        {priced ? (
          <HStack className="flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Text className="text-sm text-muted">{t('Total')}</Text>
            <Text weight="extrabold" className="text-xl">{pesoExact(priced.total)}</Text>
          </HStack>
        ) : validRoute && quote === undefined ? (
          <HStack accessibilityLiveRegion="polite" className="items-center gap-2">
            <Spinner size="small" />
            <Text className="text-sm text-muted">{t('Calculating fare...')}</Text>
          </HStack>
        ) : null}
        <Button title={t('Continue to payment')} disabled={!ready} loading={submit.pending} onPress={() => void book()} />
      </VStack>
    }>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-6">
        {route ? (
          <SectionCard Icon={MapIcon} title={t('Suggested route')} className="bg-primary-soft">
            <Text weight="bold">{route.name}</Text>
            <Text className="text-sm">{route.stopNames.join(' → ')}</Text>
            <Text className="text-sm text-muted">{t(boat ? 'Your boat operator gets these stops.' : 'Your driver gets these stops. You can change them with the driver on the day.')}</Text>
          </SectionCard>
        ) : null}

        {boat ? (
          <SectionCard Icon={Ship} title={t('Boat trip')}>
            <FixedPlace Glyph={CircleDot} title={t('Boat leaves from')} value={from?.name} />
            {to ? <FixedPlace Glyph={MapPin} title={t('To and back')} value={to.name} /> : null}
            <Text className="text-sm text-muted">{t('Get to the landing on your own, or book a ride to it. The boat is for your group only.')}</Text>
          </SectionCard>
        ) : null}

        {boat ? null : <>
        <SectionCard Icon={CarFront} title={t('Ride options')}>
          <Label>{t('Vehicle')}</Label>
          <HStack className="flex-wrap gap-2">
            {VEHICLE_TYPES.map((type) => {
              const enabled = vehicleIsEnabled(type);
              return <Chip key={type}
                label={enabled ? t(VEHICLE_LABEL[type]) : t('{vehicle} (soon)', { vehicle: t(VEHICLE_LABEL[type]) })}
                selected={vehicle === type} disabled={!enabled} onPress={() => setVehicle(type)} />;
            })}
          </HStack>
          <Label>{t('Trip')}</Label>
          <VStack accessibilityRole="radiogroup" accessibilityLabel={t('Trip')} className="gap-2">
            {TRIPS.map(({ value, hint, Glyph }) => (
              <OptionRow key={value} title={t(TRIP_LABEL[value])} detail={t(hint)}
                leading={<Icon as={Glyph} size="md" className="text-primary" />} selected={trip === value} onPress={() => {
                  setTrip(value);
                  choosePlace(null);
                  if ((value === 'one_way' || value === 'two_way') && fromId === toId) setTo(null);
                }} />
            ))}
          </VStack>
        </SectionCard>

        <SectionCard Icon={Route} title={t('Route')}>
          <PlaceRow Glyph={CircleDot} title={t('Pickup location')} value={from?.name}
            active={picking === 'from'} onPress={() => choosePlace(picking === 'from' ? null : 'from')} />
          {needsDropoff ? (
            <PlaceRow Glyph={MapPin} title={t('Drop-off location')} value={to?.name}
              active={picking === 'to'} onPress={() => choosePlace(picking === 'to' ? null : 'to')} />
          ) : null}
          {picking ? (
            <VStack className="gap-2">
              <SearchBar placeholder={t('Search places')} value={placeQuery}
                onChangeText={(value) => { setPlaceQuery(value); setPlaceLimit(PLACE_PAGE); }} />
              {!matchingPlaces ? <Spinner /> : matchingPlaces.length === 0 ? (
                <Text className="text-sm text-muted">{t('No matching places.')}</Text>
              ) : matchingPlaces.slice(0, placeLimit).map((place) => (
                <SelectRow key={place.id} title={place.name} selected={(picking === 'from' ? fromId : toId) === place.id}
                  onPress={() => {
                    if (picking === 'from') setFrom(place.id);
                    else setTo(place.id);
                    choosePlace(null);
                  }} />
              ))}
              {matchingPlaces && matchingPlaces.length > placeLimit ? (
                <TextButton title={t('Show more places')} onPress={() => setPlaceLimit((limit) => limit + PLACE_PAGE)} />
              ) : null}
            </VStack>
          ) : null}
        </SectionCard>
        </>}

        <SectionCard Icon={CalendarDays} title={t('Schedule')} hint={t('Manila time')}>
          <VStack className="gap-3">
            <Label>{t('Pickup day')}</Label>
            <DateCalendarField date={date} firstDate={firstDate} lastDate={lastDate} label={t('Pickup day')}
              onOpen={() => setActiveTime(null)} onSelect={setPickupDay} />
            <RideTimeField label={t('Pickup time')} value={pickupTime} open={activeTime === 'pickup'}
              initialTime={date === firstDate
                ? MANILA_CLOCK.format(Math.min(Math.ceil(minPickupAt / MINUTE) * MINUTE + MINUTE, rideTime(firstDate, '23:59')))
                : '09:00'}
              onToggle={() => setActiveTime(activeTime === 'pickup' ? null : 'pickup')} onClose={() => setActiveTime(null)}
              onSelect={(time) => { setPickupTime(time); setReturnNextDay(undefined); }} />
            {trip === 'two_way' ? (
              <>
                {returnMustBeNextDay ? <Text className="text-sm text-muted">{t('Return the next day')}</Text> : canReturnNextDay ? (
                  <HStack className="flex-wrap gap-2">
                    <Chip label={t('Return on pickup day')} selected={!nextDay} onPress={() => setReturnNextDay(false)} />
                    <Chip label={t('Return the next day')} selected={nextDay} onPress={() => setReturnNextDay(true)} />
                  </HStack>
                ) : null}
                <RideTimeField label={t('Way back')} value={returnTime} open={activeTime === 'return'}
                  initialTime={Number.isFinite(earliestReturn)
                    ? MANILA_CLOCK.format(Math.max(earliestReturn, rideTime(returnDay, '00:00')))
                    : '10:00'}
                  onToggle={() => setActiveTime(activeTime === 'return' ? null : 'return')} onClose={() => setActiveTime(null)}
                  onSelect={setReturnTime} />
              </>
            ) : null}
            <Text className="text-sm text-muted">{t('Book up to {days} days ahead.', { days: bookAheadDays })}</Text>
          </VStack>
        </SectionCard>

        {pastDrivers && pastDrivers.length > 0 ? (
          <SectionCard Icon={UserRound} title={t('Driver preference')}>
            <HStack className="flex-wrap gap-2">
              <Chip label={t('Any available')} selected={!requested} onPress={() => setAskFor(null)} />
              {pastDrivers.map((driver) => <Chip key={driver.driverId} label={driver.name} selected={requested?.driverId === driver.driverId} onPress={() => setAskFor(driver.driverId)} />)}
            </HStack>
            <Text className="text-sm text-muted">{requested ? t("{name} is asked first. If they can't make it, the next available driver takes your ride.", { name: requested.name }) : t('You can ask for a driver you rode with before.')}</Text>
          </SectionCard>
        ) : null}

        {needsPhone ? (
          <SectionCard Icon={UserRound} title={t('Contact details')}>
            <LabeledInput label={t('Your mobile number')} placeholder={t('09XX XXX XXXX')} keyboardType="phone-pad" autoComplete="tel" value={phone} onChangeText={setPhone} />
            <Text className="text-sm text-muted">{t('Your driver calls or texts you on it. It is shown to them only while your ride is on.')}</Text>
          </SectionCard>
        ) : null}

        {priced ? (
          <SectionCard Icon={ReceiptText} title={t('Price')}>
            <FareBreakdown prepaid fare={priced.fare} bookingFee={priced.bookingFee} total={priced.total} />
            {boat ? <Text className="text-sm text-muted">{t('Fixed boat price. The boat waits while you visit.')}</Text>
              : priced.terms.hours ? <Text className="text-sm text-muted">{t('Includes {hours} h and {km} km.', { hours: priced.terms.hours, km: priced.terms.includedKm ?? 0 })}</Text> : null}
            {trip === 'two_way' && priced.terms.waitingFreeMinutes ? <Text className="text-sm text-muted">{t('The driver waits up to {minutes} min free.', { minutes: priced.terms.waitingFreeMinutes })}</Text> : null}
          </SectionCard>
        ) : null}
      </VStack>
    </Screen>
  );
}

function FixedPlace({ Glyph, title, value }: { Glyph: LucideIcon; title: string; value?: string }) {
  return (
    <HStack className="min-h-14 items-center gap-3 rounded-field bg-cream px-3 py-2">
      <Icon as={Glyph} size="md" className="text-primary" />
      <VStack className="min-w-0 flex-1">
        <Text weight="medium" className="text-xs text-muted">{title}</Text>
        <Text weight="bold" className="text-sm">{value ?? '…'}</Text>
      </VStack>
    </HStack>
  );
}

function PlaceRow({ Glyph, title, value, active, onPress }: { Glyph: LucideIcon; title: string; value?: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: active }} onPress={onPress}
      className={cn('min-h-14 flex-row items-center gap-3 rounded-field px-3 py-2', active ? 'bg-primary-soft' : 'bg-cream')}>
      <Icon as={Glyph} size="md" className="text-primary" />
      <VStack className="min-w-0 flex-1">
        <Text weight={value ? 'medium' : 'bold'} className={value ? 'text-xs text-muted' : 'text-sm'}>{title}</Text>
        {value ? <Text weight="bold" className="text-sm">{value}</Text> : null}
      </VStack>
      <Icon as={ChevronRight} size="sm" className="text-primary" />
    </Pressable>
  );
}

function RideTimeField({ label, value, initialTime, open, onToggle, onClose, onSelect }: {
  label: string;
  value: string;
  initialTime: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (time: string) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState<Date>();
  const [hours, minutes] = (CLOCK_PATTERN.test(value) ? value : initialTime).split(':').map(Number);
  const pickerValue = draft ?? new Date(2000, 0, 15, hours, minutes);

  function confirm(selection: Date) {
    onSelect(`${pad(selection.getHours())}:${pad(selection.getMinutes())}`);
    onClose();
  }

  if (Platform.OS === 'web') {
    return <LabeledInput label={label} value={value} placeholder="HH:MM" inputMode="numeric" maxLength={5}
      onChangeText={(text) => {
        const digits = text.replace(/\D/g, '').slice(0, 4);
        onSelect(digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);
      }} />;
  }

  return (
    <VStack className="gap-2">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => { setDraft(undefined); onToggle(); }}
        className="min-h-12 flex-row items-center gap-3 rounded-input border border-line px-3 py-2 data-[active=true]:bg-primary-soft">
        <Icon as={Clock3} size="md" className="text-primary" />
        <VStack className="min-w-0 flex-1">
          <Text weight={value ? 'medium' : 'semibold'} className={value ? 'text-xs text-muted' : 'text-sm'}>{label}</Text>
          {value ? <Text weight="bold" className="text-sm">{clockLabel(value)}</Text> : null}
        </VStack>
        <Icon as={ChevronDown} size="md" className="text-muted" />
      </Pressable>
      {open && Platform.OS === 'android' ? (
        <DateTimePicker mode="time" presentation="dialog" is24Hour={false} value={pickerValue} onDismiss={onClose}
          onValueChange={(_, selection) => confirm(selection)} />
      ) : null}
      {open && Platform.OS === 'ios' ? (
        <VStack className="gap-2 rounded-input border border-line p-2">
          <DateTimePicker mode="time" display="spinner" locale="en_US" value={pickerValue} onValueChange={(_, selection) => setDraft(selection)} />
          <Button title={t('Use this time')} variant="outline" onPress={() => confirm(pickerValue)} />
        </VStack>
      ) : null}
    </VStack>
  );
}
