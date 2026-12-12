import { colors } from '@kadao/ui';
import { Share2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { cn } from '@/lib/cn';

import { Icon } from './gluestack';
import { GlassCard } from './surfaces';
import { Text } from './text';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const CHECK_LENGTH = 40;
const CONFETTI = [colors.primary, colors.pink, colors.accent, colors.success, colors.warning, colors.star];

/** One confetti piece: flies out on its angle, drifts down and fades. */
function Piece({ i, burst }: { i: number; burst: SharedValue<number> }) {
  const angle = (i / 18) * Math.PI * 2 + (i % 3) * 0.3;
  const dist = 70 + (i % 4) * 18;
  const style = useAnimatedStyle(() => ({
    opacity: burst.value === 0 ? 0 : 1 - burst.value,
    transform: [
      { translateX: Math.cos(angle) * dist * burst.value },
      { translateY: Math.sin(angle) * dist * burst.value + 30 * burst.value * burst.value },
      { rotate: `${burst.value * 360 * (i % 2 ? 1 : -1)}deg` },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', width: i % 3 ? 8 : 6, height: i % 3 ? 4 : 10, borderRadius: 2, backgroundColor: CONFETTI[i % CONFETTI.length] }, style]}
    />
  );
}

/**
 * The moment after paying: a check draws itself inside a disc, a ring expands and confetti bursts (tap to replay).
 * Shows a code the tourist can share (trip code, order number).
 */
export function SuccessHero({ title, body, code, codeLabel = 'Code' }: { title: string; body?: string; code?: string; codeLabel?: string }) {
  const draw = useSharedValue(0);
  const disc = useSharedValue(0);
  const ring = useSharedValue(0);
  const burst = useSharedValue(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    disc.value = 0;
    draw.value = 0;
    ring.value = 0;
    burst.value = 0;
    disc.value = withSpring(1, { damping: 12, stiffness: 160 });
    draw.value = withDelay(250, withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }));
    ring.value = withDelay(250, withTiming(1, { duration: 700, easing: Easing.out(Easing.quad) }));
    burst.value = withDelay(350, withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }));
  }, [run, disc, draw, ring, burst]);

  const discStyle = useAnimatedStyle(() => ({ transform: [{ scale: disc.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: 1 - ring.value, transform: [{ scale: 1 + ring.value * 0.8 }] }));
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: CHECK_LENGTH * (1 - draw.value) }));

  return (
    <View className="items-center gap-2 py-4">
      <Pressable accessibilityRole="button" accessibilityLabel="Replay" onPress={() => setRun((n) => n + 1)} className="h-32 w-32 items-center justify-center">
        <Animated.View style={[{ position: 'absolute', width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: colors.success }, ringStyle]} />
        {Array.from({ length: 18 }).map((_, i) => (
          <Piece key={i} i={i} burst={burst} />
        ))}
        <Animated.View
          style={[{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' }, discStyle]}>
          <Svg width={48} height={48} viewBox="0 0 24 24">
            <AnimatedPath
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke={colors.white}
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              strokeDasharray={CHECK_LENGTH}
              animatedProps={checkProps}
            />
          </Svg>
        </Animated.View>
      </Pressable>
      <Text weight="extrabold" className="text-center text-2xl tracking-tight">
        {title}
      </Text>
      {body ? <Text className="text-center text-sm leading-5 text-muted">{body}</Text> : null}
      {code ? (
        <GlassCard className="mt-2 rounded-full">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Share ${codeLabel} ${code}`}
            onPress={() => void Share.share({ message: `${codeLabel}: ${code}` })}
            className="flex-row items-center gap-3 px-5 py-2.5">
            <Text className="text-xs uppercase tracking-widest text-muted">{codeLabel}</Text>
            <Text weight="extrabold" className="text-lg tracking-[3px] text-primary">
              {code}
            </Text>
            <Icon as={Share2} size="sm" className="text-primary" />
          </Pressable>
        </GlassCard>
      ) : null}
    </View>
  );
}

/** Pulsing dot for the current step. */
function Pulse() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 0 })), -1);
  }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - p.value), transform: [{ scale: 1 + p.value * 1.2 }] }));
  return <Animated.View style={[{ position: 'absolute', width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary }, style]} />;
}

/** Vertical progress tracker: the line fills to the current step, which pulses. */
export function Tracker({ steps, current, tone = 'primary' }: { steps: string[]; current: number; tone?: 'primary' | 'danger' }) {
  return (
    <View accessibilityLabel={`Step ${current + 1} of ${steps.length}: ${steps[current] ?? ''}`}>
      {steps.map((label, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <View key={label} className="flex-row gap-3">
            <View className="w-6 items-center">
              {i < steps.length - 1 ? (
                <View className={cn('absolute top-3 h-full w-0.5', done ? 'bg-primary' : 'bg-line')} />
              ) : null}
              <View className="h-6 w-6 items-center justify-center">
                {now && tone === 'primary' ? <Pulse /> : null}
                <View
                  className={cn(
                    'h-3.5 w-3.5 rounded-full border-2',
                    done
                      ? 'border-primary bg-primary'
                      : now
                        ? tone === 'danger'
                          ? 'border-danger bg-danger'
                          : 'border-primary bg-white'
                        : 'border-line bg-white',
                  )}
                />
              </View>
            </View>
            <Text weight={now ? 'bold' : 'medium'} className={cn('flex-1 text-sm leading-6', i < steps.length - 1 && 'pb-2', i <= current ? 'text-ink' : 'text-muted')}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** A number that counts up to its value when it appears or changes. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const from = 0;
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / 600);
      setShown(Math.round(from + (value - from) * (1 - (1 - t) * (1 - t))));
      if (t === 1) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
  }, [value]);
  return (
    <Text weight="extrabold" className={className}>
      {shown}
    </Text>
  );
}

/** Ring that sweeps to `value` (0 to 1) when it changes; put the count or label inside as children. */
export function ProgressRing({
  value,
  size = 72,
  stroke = 8,
  color = colors.primary,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(Math.max(0, Math.min(1, value)), { duration: 800, easing: Easing.out(Easing.cubic) });
  }, [value, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - p.value) }));
  return (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.line} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          animatedProps={props}
        />
      </Svg>
      {children}
    </View>
  );
}
