import { colors, diagonal, gradients } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { Car, CircleDot, MapPin, RotateCw } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Icon, Text } from '@/components/ui';

type Props = {
  from: string;
  to: string;
  when: string;
  code: string;
  driver?: { name: string; vehicle: string; plate: string } | null;
  /** What the back of the pass shows: fare breakdown and payment. */
  back: ReactNode;
};

const FLIP = { damping: 16, stiffness: 140, mass: 0.8 };

/**
 * Wallet-style ride pass: route, pickup time, driver and the trip code on the front;
 * tap to flip it over in 3D to the fare and payment on the back.
 */
export function TripPass({ from, to, when, code, driver, back }: Props) {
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
      <View>
        {/* Front */}
        <Animated.View style={[{ backfaceVisibility: 'hidden' }, front]}>
          <LinearGradient colors={[...gradients.ride]} start={diagonal.start} end={diagonal.end} style={{ borderRadius: 28, overflow: 'hidden' }}>
            <View className="gap-4 p-5">
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <View className="h-8 w-8 items-center justify-center rounded-full bg-white/20">
                    <Icon as={Car} size="sm" className="text-white" />
                  </View>
                  <Text weight="bold" className="text-sm text-white">
                    Ride pass
                  </Text>
                </View>
                <Text className="text-xs text-white/80">{when}</Text>
              </View>

              <View className="gap-1">
                <Stop Glyph={CircleDot} label="From" value={from} />
                <View className="ml-[11px] h-4 w-0.5 border-l-2 border-dashed border-white/50" />
                <Stop Glyph={MapPin} label="To" value={to} />
              </View>

              {/* Tear line with punched notches, like a ticket. */}
              <View className="-mx-5 flex-row items-center">
                <View className="h-6 w-3 rounded-r-full bg-cream" />
                <View className="mx-2 h-0 flex-1 border-t-2 border-dashed border-white/40" />
                <View className="h-6 w-3 rounded-l-full bg-cream" />
              </View>

              <View className="flex-row items-end justify-between">
                <View className="flex-1">
                  <Text className="text-[11px] uppercase tracking-widest text-white/70">Driver</Text>
                  <Text weight="bold" numberOfLines={1} className="text-base text-white">
                    {driver ? driver.name : 'Finding a driver…'}
                  </Text>
                  {driver ? <Text className="text-xs text-white/80">{`${driver.vehicle} · ${driver.plate}`}</Text> : null}
                </View>
                <View className="items-end">
                  <Text className="text-[11px] uppercase tracking-widest text-white/70">Trip code</Text>
                  <Text weight="extrabold" className="text-3xl tracking-[5px] text-white">
                    {code}
                  </Text>
                </View>
              </View>
              <View className="flex-row items-center justify-center gap-1.5">
                <Icon as={RotateCw} size="2xs" className="text-white/70" />
                <Text className="text-[11px] text-white/70">Tap for fare and payment</Text>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Back */}
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backfaceVisibility: 'hidden' }, rear]}>
          <View className="flex-1 gap-2 rounded-card-lg border border-line bg-white p-5 shadow-soft">
            <View className="flex-row items-center justify-between">
              <Text weight="bold">Fare and payment</Text>
              <Icon as={RotateCw} size="xs" className="text-faint" />
            </View>
            {back}
          </View>
        </Animated.View>
      </View>
    </Pressable>
  );
}

function Stop({ Glyph, label, value }: { Glyph: typeof MapPin; label: string; value: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-6 w-6 items-center justify-center">
        <Glyph size={20} color={colors.white} />
      </View>
      <View className="flex-1">
        <Text className="text-[11px] uppercase tracking-widest text-white/70">{label}</Text>
        <Text weight="bold" numberOfLines={1} className="text-base text-white">
          {value}
        </Text>
      </View>
    </View>
  );
}
