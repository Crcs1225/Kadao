import type { OrderStatus } from '@kadao/core';
import { colors } from '@kadao/ui';
import { Bike, ChefHat, CircleCheck, CookingPot, PackageCheck, Smile, Sparkles, Utensils, type LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import { Box } from '@/components/ui/gluestack';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

const stages: Partial<Record<OrderStatus, { Icon: LucideIcon; background: string; accent: string }>> = {
  confirmed: { Icon: ChefHat, background: colors.primarySoft, accent: colors.primary },
  preparing: { Icon: Utensils, background: colors.cream, accent: colors.warning },
  cooking: { Icon: CookingPot, background: colors.cream, accent: colors.warning },
  ready: { Icon: PackageCheck, background: colors.primarySoft, accent: colors.primary },
  out_for_delivery: { Icon: Bike, background: colors.primarySoft, accent: colors.primary },
  served: { Icon: CircleCheck, background: colors.primarySoft, accent: colors.success },
};

export function OrderProgressArt({ status }: { status: OrderStatus }) {
  const stage = stages[status];
  const reduceMotion = useReducedMotion();
  const phase = useSharedValue(0);
  const movingSideways = status === 'out_for_delivery';

  useEffect(() => {
    if (!stage || reduceMotion || status === 'served') return;
    phase.value = withRepeat(withTiming(1, {
      duration: movingSideways ? 1200 : 1650,
      easing: Easing.inOut(Easing.sin),
    }), -1, true);
    return () => {
      cancelAnimation(phase);
      phase.value = 0;
    };
  }, [movingSideways, phase, reduceMotion, stage, status]);

  const movement = useAnimatedStyle(() => ({
    transform: [
      { translateX: movingSideways ? phase.value * 8 - 4 : 0 },
      { translateY: movingSideways ? -phase.value * 2 : -phase.value * 6 },
      { rotate: `${movingSideways ? -phase.value * 6 : phase.value * 4}deg` },
    ],
  }));

  if (!stage) return null;
  const { Icon, accent, background } = stage;
  return (
    <Box
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-[118px] w-[118px] items-center justify-center self-center rounded-[36px]"
      style={{ backgroundColor: background }}>
      <Box className="absolute bottom-5 h-2 w-12 rounded-full bg-white/70" />
      <Box className="absolute right-3 top-4">
        <Sparkles size={17} color={accent} strokeWidth={1.6} />
      </Box>
      <Animated.View style={movement}>
        <Box className="h-[66px] w-[66px] items-center justify-center overflow-hidden rounded-full bg-white">
          {status === 'confirmed' ? (
            <>
              <Box className="absolute top-1 z-10 bg-white">
                <ChefHat size={35} color={accent} strokeWidth={1.9} />
              </Box>
              <Box className="absolute bottom-2">
                <Smile size={32} color={colors.ink} strokeWidth={1.8} />
              </Box>
            </>
          ) : <Icon size={40} color={accent} strokeWidth={1.8} />}
        </Box>
      </Animated.View>
    </Box>
  );
}
