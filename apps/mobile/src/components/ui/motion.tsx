import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, type ViewStyle } from 'react-native';

/** Runs `animate` unless the phone asks for less motion (then the page simply changes). */
async function ifMotion(animate: () => void) {
  if (!(await AccessibilityInfo.isReduceMotionEnabled().catch(() => false))) animate();
}

/** Content that slides in softly. Give it a new `key` to play it again (the next step of a form). */
export function Appear({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const [shown] = useState(() => new Animated.Value(1));
  useEffect(() => {
    void ifMotion(() => {
      shown.setValue(0.2);
      Animated.timing(shown, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false }).start();
    });
  }, [shown]);
  return <Animated.View style={[style, { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>{children}</Animated.View>;
}

/** Shakes once whenever `signal` becomes a new error, so a refusal is felt and not only read. */
export function Shake({ signal, children }: { signal: string | number | null; children: ReactNode }) {
  const [x] = useState(() => new Animated.Value(0));
  const last = useRef(signal);
  useEffect(() => {
    const changed = signal !== last.current;
    last.current = signal;
    if (!changed || !signal) return;
    void ifMotion(() => {
      const to = (toValue: number) => Animated.timing(x, { toValue, duration: 55, useNativeDriver: true, isInteraction: false });
      Animated.sequence([to(8), to(-8), to(6), to(-4), to(0)]).start();
    });
  }, [signal, x]);
  return <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>;
}
