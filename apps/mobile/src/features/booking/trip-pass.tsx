import { colors, diagonal, gradients } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { Car, CircleDot, MapPin, RotateCw } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, Box } from '@/components/ui/gluestack';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { TripQr } from '@/components/trip-qr';
import { Icon, Text } from '@/components/ui';

type Props = {
  matching: boolean;
  from: string;
  to: string;
  code: string;
  /** The hidden secret of the ride QR (only on the passenger's own booking). */
  secret?: string | null;
  driver?: { name: string; vehicle: string; plate: string } | null;
  /** Show the trip code as a QR too, for the driver to scan when they arrive. */
  qr?: boolean;
  /** What the back of the pass shows: fare breakdown and payment. */
  back: ReactNode;
};

const FLIP = { damping: 16, stiffness: 140, mass: 0.8 };

/**
 * Wallet-style ride pass: route, driver and the trip code on the front;
 * tap to flip it over in 3D to the fare and payment on the back.
 */
export function TripPass({ from, to, code, secret = null, driver, matching, qr = false, back }: Props) {
  const [flipped, setFlipped] = useState(false);
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.value = withSpring(flipped ? 1 : 0, FLIP);
  }, [flipped, spin]);
  const front = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(spin.value, [0, 1], [0, 180])}deg` }],
    opacity: spin.value < 0.5 ? 1 : 0,
  }));
  const rear = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(spin.value, [0, 1], [180, 360])}deg` }],
    opacity: spin.value < 0.5 ? 0 : 1,
  }));
  const flip = () => setFlipped((f) => !f);

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={flipped ? 'Show the ride pass' : 'Show fare and payment'} onPress={flip}>
      <Box>
        {/* Front */}
        <Animated.View style={[{ backfaceVisibility: 'hidden' }, front]}>
          <LinearGradient colors={[...gradients.ride]} start={diagonal.start} end={diagonal.end} style={{ borderRadius: 28, overflow: 'hidden' }}>
            <Box className="gap-4 p-5">
              <Box className="gap-3">
                <Box className="flex-row items-center gap-2">
                  <Box className="h-8 w-8 items-center justify-center rounded-full bg-white/20">
                    <Icon as={Car} size="sm" className="text-white" />
                  </Box>
                  <Text weight="bold" className="text-sm text-white">Ride pass</Text>
                </Box>
                {driver || matching ? <Box className="gap-0.5">
                  <Text className="text-[11px] uppercase tracking-widest text-white/70">Driver</Text>
                  <Text weight="bold" className="text-base text-white">
                    {driver ? driver.name : 'Finding a driver…'}
                  </Text>
                  {driver ? <Text className="text-xs text-white/80">{`${driver.vehicle} · ${driver.plate}`}</Text> : null}
                </Box> : null}
              </Box>

              <Box className="gap-1">
                <Stop Glyph={CircleDot} label="From" value={from} />
                <Box className="ml-[11px] h-4 w-0.5 border-l-2 border-dashed border-white/50" />
                <Stop Glyph={MapPin} label="To" value={to} />
              </Box>

              {/* Tear line with punched notches, like a ticket. */}
              <Box className="-mx-5 flex-row items-center">
                <Box className="h-6 w-3 rounded-r-full bg-cream" />
                <Box className="mx-2 h-0 flex-1 border-t-2 border-dashed border-white/40" />
                <Box className="h-6 w-3 rounded-l-full bg-cream" />
              </Box>

              <Box className="items-center gap-0.5">
                <Text className="text-[11px] uppercase tracking-widest text-white/70">Trip code</Text>
                <Text weight="extrabold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
                  className="w-full text-center text-3xl tracking-[5px] text-white">
                  {code}
                </Text>
                {qr ? (
                  <Box className="mt-2 items-center gap-1">
                    <Box className="rounded-2xl bg-white p-2">
                      <TripQr code={code} secret={secret} size={168} />
                    </Box>
                    <Text className="text-[11px] text-white/80">Your driver scans this at pickup and at drop-off</Text>
                  </Box>
                ) : null}
              </Box>
              <Box className="flex-row items-center justify-center gap-1.5">
                <Icon as={RotateCw} size="2xs" className="text-white/70" />
                <Text className="text-[11px] text-white/70">Tap for fare and payment</Text>
              </Box>
            </Box>
          </LinearGradient>
        </Animated.View>

        {/* Back */}
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backfaceVisibility: 'hidden' }, rear]}>
          <Box className="flex-1 gap-2 rounded-card-lg border border-line bg-white p-5 shadow-soft">
            <Box className="flex-row items-center justify-between">
              <Text weight="bold">Fare and payment</Text>
              <Icon as={RotateCw} size="xs" className="text-faint" />
            </Box>
            {back}
          </Box>
        </Animated.View>
      </Box>
    </Pressable>
  );
}

function Stop({ Glyph, label, value }: { Glyph: typeof MapPin; label: string; value: string }) {
  return (
    <Box className="flex-row items-center gap-3">
      <Box className="h-6 w-6 items-center justify-center">
        <Glyph size={20} color={colors.white} />
      </Box>
      <Box className="flex-1">
        <Text className="text-[11px] uppercase tracking-widest text-white/70">{label}</Text>
        <Text weight="bold" numberOfLines={1} className="text-base text-white">
          {value}
        </Text>
      </Box>
    </Box>
  );
}
