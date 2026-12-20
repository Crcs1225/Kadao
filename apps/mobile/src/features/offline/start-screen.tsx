import { afterSteps, currentTrip } from '@kadao/core';
import { colors } from '@kadao/ui';
import { reloadAppAsync } from 'expo';
import { CloudOff } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Box } from '@/components/ui/gluestack';

import { TripQr } from '@/components/trip-qr';
import { Button, Card, Label, LaunchScreen, Screen, Text, useAfter } from '@/components/ui';
import { ContactButtons } from '@/features/booking/contact-buttons';
import { useKeptNumbers } from '@/features/safety/emergency-numbers';
import { SosPanel } from '@/features/safety/sos-panel';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { whenLabel } from '@/lib/time';

import { useKit, type Kit, type KeptTrip } from './kit';
import { useOnline, useWaiting } from './outbox';
import { TripSteps } from './trip-steps';
import { WaitingNote } from './waiting-note';

const PATIENCE_MS = 7_000;

/**
 * While the app opens. Without signal, signing in cannot finish: after a few seconds the person gets what this phone
 * kept instead, enough to run a ride and to ask for help. Uses no server data.
 */
export function StartScreen({ children = <LaunchScreen /> }: { children?: ReactNode }) {
  const kit = useKit();
  const online = useOnline();
  const stuck = useAfter(!online, PATIENCE_MS);
  return stuck && kit?.role ? <KeptScreen kit={kit} /> : children;
}

function KeptScreen({ kit }: { kit: Kit }) {
  const t = useT();
  const numbers = useKeptNumbers();
  const [now] = useState(() => Date.now());
  const trips = afterSteps(kit.trips, useWaiting());
  const first = currentTrip(trips, (x) => x.pickupAt, now);
  const others = trips.filter((x) => x !== first);
  return (
    <Screen>
      <Box className="gap-4 px-6 pt-6">
        <Box className="flex-row items-center gap-3">
          <CloudOff size={28} color={colors.primary} />
          <Text weight="extrabold" accessibilityRole="header" className="flex-1 text-2xl">{t('No signal yet')}</Text>
        </Box>
        <Text className="text-sm text-muted">{t('This is what your phone saved. Kadao opens by itself when there is signal.')}</Text>
        <Button title={t('Try again')} variant="outline" onPress={() => void reloadAppAsync()} />
        <WaitingNote owner={kit.owner} />
        {first ? <TripCard kit={kit} trip={first} now /> : null}
        {others.map((x) => <TripCard key={x.bookingId} kit={kit} trip={x} />)}
        {trips.length === 0 ? <Text className="text-sm text-muted">{t('You have no ride with a driver right now.')}</Text> : null}
      </Box>
      <SosPanel owner={kit.owner} contact={kit.contact} numbers={numbers} trip={first && kit.role === 'tourist'
        ? { bookingId: first.bookingId, driverName: first.who, vehicle: first.vehicle ?? undefined, tripCode: first.tripCode ?? undefined, destination: first.destination }
        : { bookingId: first?.bookingId ?? null, destination: first?.destination }} />
    </Screen>
  );
}

function TripCard({ kit, trip, now = false }: { kit: Kit; trip: KeptTrip; now?: boolean }) {
  const t = useT();
  return (
    <Card className={now ? 'gap-3 border-primary' : 'gap-3'}>
      <Label>{trip.status === 'in_progress' ? t('On trip') : trip.pickupAt ? whenLabel(trip.pickupAt) : t('Ride')}</Label>
      <Box className="gap-1">
        <Text weight="bold" className="text-lg">{trip.who}</Text>
        {trip.vehicle ? <Text className="text-sm text-muted">{trip.vehicle}</Text> : null}
        <Text className="text-sm">{trip.pickup}{trip.destination ? ` → ${trip.destination}` : ''}</Text>
      </Box>
      {trip.tripCode ? (
        <Box className="items-center gap-1 rounded-2xl bg-cream p-3">
          <Label>{t('Trip code — show this to your driver')}</Label>
          <Text weight="extrabold" className="text-3xl tracking-widest text-primary">{trip.tripCode}</Text>
          {trip.status === 'accepted' || trip.status === 'in_progress' ? (
            <Box className="mt-1 rounded-2xl bg-white p-2">
              <TripQr code={trip.tripCode} secret={trip.qrSecret ?? null} size={168} />
            </Box>
          ) : null}
        </Box>
      ) : null}
      <ContactButtons phone={trip.phone} who={trip.who} />
      {kit.role === 'driver' && now ? (
        <>
          <Text weight="bold" className="text-success">{trip.cashDue > 0 ? t('Collect {amount} cash at the end', { amount: pesoExact(trip.cashDue) }) : t('Paid online: collect no cash. Kadao pays your share weekly.')}</Text>
          <TripSteps owner={kit.owner} trip={trip} />
        </>
      ) : null}
    </Card>
  );
}
