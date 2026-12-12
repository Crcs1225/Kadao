import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { AlertTriangle, Phone, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Badge, Button, Card, enterStep, MotionView, Screen, Text } from '@/components/ui';
import { Pressable } from '@/components/ui/gluestack';
import { useTenant } from '@/lib/session';

import { shareSos, SOS_FALLBACK_ERROR } from './sos';

/** Offline fallback so the screen is useful with no signal (D-09 / P1-14). */
const BUNDLED = [{ label: 'National emergency', number: '911', verified: true }];

/** SOS (D-09): share location and trip details with a contact, and call emergency numbers. */
export function SosScreen() {
  const { tenantSlug } = useTenant();
  const numbers = useQuery(api.catalog.emergencyNumbers, { tenantSlug }) ?? BUNDLED;
  const bookings = useQuery(api.bookings.mine, {});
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
          ? {
              bookingId: active._id,
              driverName: active.driver?.name,
              plate: active.driver?.plate,
              vehicle: active.driver?.vehicleDescription,
              tripCode: active.tripCode,
              destination: active.destinationName,
            }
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
    <Screen>
      <MotionView entering={enterStep(0)} className="items-center px-6 pt-10">
        <View className="h-36 w-36 items-center justify-center rounded-full bg-danger-soft/60">
          <View className="h-28 w-28 items-center justify-center rounded-full bg-danger-soft">
            <View className="h-20 w-20 items-center justify-center rounded-full bg-danger shadow-soft">
              <AlertTriangle size={36} color={colors.white} />
            </View>
          </View>
        </View>
        <Text weight="extrabold" className="mt-5 text-2xl tracking-tight">
          Emergency help
        </Text>
        <Text className="mt-2 text-center text-sm text-muted">
          {active
            ? 'Share your location and trip details (driver, plate, trip code) with someone you trust.'
            : 'Share your location with someone you trust, or call for help.'}
        </Text>
      </MotionView>
      <MotionView entering={enterStep(1)} className="mt-6 px-6">
        <Button title="Share my location" variant="danger" icon={<Share2 size={18} color={colors.white} />} loading={sharing} onPress={() => void onShare()} />
        {error ? <Text className="mt-2 text-center text-sm text-danger">{error}</Text> : null}
      </MotionView>
      <View className="mt-8 gap-3 px-6">
        {numbers.map((n, i) => (
          <Card key={n.label} index={i + 2} className="flex-row items-center gap-4">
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
                accessibilityRole="button"
                className="h-12 w-12 items-center justify-center rounded-full bg-danger shadow-soft data-[active=true]:scale-95">
                <Phone size={20} color={colors.white} />
              </Pressable>
            ) : null}
          </Card>
        ))}
      </View>
    </Screen>
  );
}
