import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { AlertTriangle } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Header, Screen, Text } from '@/components/ui';
import { useKit } from '@/features/offline/kit';
import { useT } from '@/lib/i18n';
import { useProfile } from '@/lib/session';

import { useEmergencyNumbers } from './emergency-numbers';
import type { SosTrip } from './sos';
import { SosPanel } from './sos-panel';

/**
 * SOS (D-09): share location and trip details with a contact, and call emergency numbers. Drivers and guides
 * use it without a tourist's rides (`withRides={false}`); a driver's ride under way is given as `trip`.
 */
export function SosScreen({ withRides = true, trip, back = false }: { withRides?: boolean; trip?: SosTrip; back?: boolean } = {}) {
  const t = useT();
  const numbers = useEmergencyNumbers();
  const bookings = useQuery(api.bookings.mine, withRides ? {} : 'skip');
  const details = useQuery(api.me.details, {});
  const profile = useProfile();
  const kit = useKit();
  const active = bookings?.find((b) => b.status === 'in_progress') ?? bookings?.find((b) => b.status === 'accepted') ?? null;

  return (
    <Screen header={back ? <Header title={t('Safety')} /> : undefined}>
      <Box className="items-center px-6 pt-10">
        <Box className="h-24 w-24 items-center justify-center rounded-full bg-danger-soft">
          <AlertTriangle size={44} color={colors.danger} />
        </Box>
        <Text weight="extrabold" className="mt-5 text-2xl tracking-tight">{t('Emergency help')}</Text>
        <Text className="mt-2 text-center text-sm text-muted">
          {active ? t('Share your location and trip details (driver, plate, trip code) with someone you trust.') : t('Share your location with someone you trust, or call for help.')}
        </Text>
      </Box>
      <SosPanel
        owner={profile?._id ?? kit?.owner ?? null}
        contact={details ? details.emergencyContact : kit?.contact ?? null}
        numbers={numbers}
        trip={active
          ? { bookingId: active._id, driverName: active.driver?.name, plate: active.driver?.plate, vehicle: active.driver?.vehicleDescription, tripCode: active.tripCode, destination: active.destinationName }
          : trip ?? { bookingId: null }}
      />
    </Screen>
  );
}
