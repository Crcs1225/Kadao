import { styled } from 'nativewind';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';
import Animated, { FadeInDown, type AnimatedProps } from 'react-native-reanimated';

type MotionProps = ViewProps & Pick<AnimatedProps<ViewProps>, 'entering' | 'exiting' | 'layout'>;

/** Reanimated view that takes `className` (NativeWind v5 needs `styled` for third-party components). */
export const MotionView = styled(Animated.View as unknown as ComponentType<MotionProps>, { className: 'style' });

/** Staggered entrance for stacked sections (gluestack kitchen-sink showcase style). Honors the system reduce-motion setting. */
export const enterStep = (step: number) =>
  FadeInDown.delay(80 * step)
    .duration(420)
    .springify()
    .damping(18);
