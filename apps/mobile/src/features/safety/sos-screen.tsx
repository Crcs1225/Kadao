import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { AlertTriangle, Phone, Share2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Badge, Button, Card, Screen, Text } from '@/components/ui';
import { useTenant } from '@/lib/session';

import { shareSos, SOS_FALLBACK_ERROR } from './sos';

/** Offline fallback so the screen is useful with no signal (D-09 / P1-14). */
const BUNDLED = [{ label: 'National emergency', number: '911', verified: true }];

/**
 * SOS (D-09): share location and trip details with a contact, and call emergency numbers. Guides use it
 * without ride details (`withRides={false}`): it shares their location and logs the SOS for the LGU.
 */
export function SosScreen({ withRides = true, header }: { withRides?: boolean; header?: ReactNode } = {}) {
  const { tenantSlug } = useTenant();
  const numbers = useQuery(api.catalog.emergencyNumbers, { tenantSlug }) ?? BUNDLED;
  const bookings = useQuery(api.bookings.mine, withRides ? {} : 'skip');
  const logSos = useMutation(api.safety.logSos);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = bookings?.find((b) => b.status === 'in_progress' || b.status === 'accepted') ?? null;

  async function onShare() {
    setSharing(true);
    setError(null);
    try {
      await shareSos(
        active
          ? { bookingId: active._id, driverName: active.driver?.name, plate: active.driver?.plate, vehicle: active.driver?.vehicleDescription, tripCode: active.tripCode, destination: active.destinationName }
          : { bookingId: null },
        logSos,
      );
    } catch {
      setError(SOS_FALLBACK_ERROR);
    } finally {
      setSharing(false);
    }
  }

  return (
    <Screen header={header}>
      <View className="items-center px-6 pt-10">
        <View className="h-24 w-24 items-center justify-center rounded-full bg-danger-soft">
          <AlertTriangle size={44} color={colors.danger} />
        </View>
        <Text weight="extrabold" className="mt-5 text-2xl tracking-tight">
          Emergency help
        </Text>
        <Text className="mt-2 text-center text-sm text-muted">
          {active ? 'Share your location and trip details (driver, plate, trip code) with someone you trust.' : 'Share your location with someone you trust, or call for help.'}
        </Text>
      </View>
      <View className="mt-6 px-6">
        <Button title="Share my location" variant="danger" icon={<Share2 size={18} color={colors.white} />} loading={sharing} onPress={() => void onShare()} />
        {error ? <Text className="mt-2 text-center text-sm text-danger">{error}</Text> : null}
      </View>
      <View className="mt-8 gap-3 px-6">
        {numbers.map((n) => (
          <Card key={n.label} className="flex-row items-center gap-4">
            <View className="flex-1">
              <Text weight="bold">{n.label}</Text>
              <View className="mt-1 flex-row items-center gap-2">
                <Text className="text-sm text-muted">{n.number}</Text>
                {!n.verified ? <Badge label="To verify" tone="warning" /> : null}
              </View>
            </View>
            {n.verified ? (
              <Pressable
                accessibilityLabel={`Call ${n.label}`}
                onPress={() => void Linking.openURL(`tel:${n.number}`).catch(() => setError(`Could not open the dialer. Dial ${n.number} yourself.`))}
                className="h-12 w-12 items-center justify-center rounded-full bg-danger active:opacity-80">
                <Phone size={20} color={colors.white} />
              </Pressable>
            ) : null}
          </Card>
        ))}
      </View>
    </Screen>
  );
}
