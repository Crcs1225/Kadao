import { api } from '@kadao/backend/api';
import { TRIP_LABEL, VEHICLE_LABEL, type LandVehicle } from '@kadao/core';
import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { BellRing } from 'lucide-react-native';

import { Button, ErrorText, SectionCard, Text, TextButton } from '@/components/ui';
import { HStack, VStack } from '@/components/ui/gluestack';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { whenLabel } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@kadao/ui/use-submit';

export type SavedRide = FunctionReturnType<typeof api.rideRequests.mine>[number];

/** Rides saved while none could be booked. Once the vehicle is open, "Book now" fills in the booking form. */
export function SavedRides({ rides, open, onBook }: { rides: SavedRide[]; open: readonly LandVehicle[]; onBook: (ride: SavedRide) => void }) {
  const t = useT();
  const remove = useMutation(api.rideRequests.remove);
  const submit = useSubmit(errorMessage);
  const now = useNow(60_000);
  if (!rides.length) return null;
  return (
    <SectionCard Icon={BellRing} title={t('Saved rides')} hint={t('Not booked yet')}>
      {rides.map((ride) => (
        <VStack key={ride.id} className="gap-1 rounded-field bg-cream px-3 py-2.5">
          <Text weight="bold" className="text-sm">{ride.toName ? `${ride.fromName} → ${ride.toName}` : ride.fromName}</Text>
          <Text className="text-xs text-muted">{t(VEHICLE_LABEL[ride.vehicle])} · {t(TRIP_LABEL[ride.tripType])} · {whenLabel(ride.pickupAt)}</Text>
          <HStack className="flex-wrap items-center justify-between gap-2">
            {open.includes(ride.vehicle)
              ? <Button title={t('Book now')} onPress={() => onBook(ride)} />
              : <Text className="flex-1 text-xs text-muted">{t(ride.pickupAt < now ? "This time has passed. We'll tell you when rides open, then choose a new time." : "We'll remind you when you can book it.")}</Text>}
            <TextButton title={t('Remove')} onPress={() => void submit.run(ride.id, async () => { await remove({ requestId: ride.id }); })} />
          </HStack>
        </VStack>
      ))}
      <ErrorText>{submit.error}</ErrorText>
    </SectionCard>
  );
}
