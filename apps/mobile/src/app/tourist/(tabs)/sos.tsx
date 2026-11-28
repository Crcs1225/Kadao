import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { AlertTriangle, Phone } from 'lucide-react-native';
import { Linking, Pressable, View } from 'react-native';

import { Badge, Card, Screen, Text } from '@/components/ui';
import { useTenant } from '@/lib/session';

/** Offline fallback so the screen is useful with no signal (D-09 / P1-14). */
const BUNDLED = [{ label: 'National emergency', number: '911', verified: true }];

/** SOS (new screen). Week 3 (D-09) adds sharing live location with emergency contacts. */
export default function Sos() {
  const { tenantSlug } = useTenant();
  const numbers = useQuery(api.catalog.emergencyNumbers, { tenantSlug }) ?? BUNDLED;

  return (
    <Screen>
      <View className="items-center px-6 pt-10">
        <View className="h-24 w-24 items-center justify-center rounded-full bg-danger-soft">
          <AlertTriangle size={44} color={colors.danger} />
        </View>
        <Text weight="extrabold" className="mt-5 text-2xl tracking-tight">
          Emergency help
        </Text>
        <Text className="mt-2 text-center text-sm text-muted">Call for help now. Sharing your live location with your emergency contacts is coming next.</Text>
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
                onPress={() => void Linking.openURL(`tel:${n.number}`)}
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
