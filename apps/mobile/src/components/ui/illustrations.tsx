import { colors } from '@kadao/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

/** Moves its picture gently up and down, unless the phone asks for less motion. */
export function Bobbing({ children, style, distance = 5 }: { children: ReactNode; style?: ViewStyle; distance?: number }) {
  const [bob] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let stopped = false;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (reduce || stopped) return;
      const step = (toValue: number) => Animated.timing(bob, { toValue, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false });
      loop = Animated.loop(Animated.sequence([step(1), step(0)]));
      loop.start();
    });
    return () => {
      stopped = true;
      loop?.stop();
    };
  }, [bob]);
  return (
    <Animated.View
      style={[style, { transform: [
        { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -distance] }) },
        { rotate: bob.interpolate({ inputRange: [0, 1], outputRange: ['-2deg', '2deg'] }) },
      ] }]}>
      {children}
    </Animated.View>
  );
}

/** A bangka with its sail and outrigger. */
export function Bangka({ size = 72 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 72 72">
      <Rect x="35" y="10" width="3" height="38" rx="1.5" fill="#554398" />
      <Path d="M40 12 C56 20 60 34 59 44 L40 44 Z" fill={colors.star} />
      <Path d="M33 18 C22 26 18 36 18 44 L33 44 Z" fill={colors.white} />
      <Path d="M8 48 H64 C60 59 52 62 44 62 H26 C17 62 11 57 8 48 Z" fill={colors.rose} />
      <Path d="M10 51 H62" stroke={colors.white} strokeWidth="2.5" strokeLinecap="round" />
      <Path d="M4 66 H50" stroke="#554398" strokeWidth="3" strokeLinecap="round" />
    </Svg>
  );
}

/** Waves across the bottom of a colored header; the front one has the page's color. */
export function Waves({ height = 56 }: { height?: number }) {
  return (
    <Svg width="100%" height={height} viewBox="0 0 400 56" preserveAspectRatio="none">
      <Path d="M0 22 C50 6 90 6 140 20 S240 36 290 20 360 8 400 18 V56 H0 Z" fill="#FFFFFF" fillOpacity={0.25} />
      <Path d="M0 32 C60 46 100 18 160 28 S270 46 320 30 380 24 400 30 V56 H0 Z" fill="#FFFFFF" fillOpacity={0.4} />
      <Path d="M0 46 C50 34 110 36 170 45 S300 52 400 38 V56 H0 Z" fill={colors.cream} />
    </Svg>
  );
}

/** Sun, sea and a bangka, for pages with nothing on them yet. */
export function BeachScene({ width = 180 }: { width?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height: width * 0.7 }}>
      <Svg width={width} height={width * 0.7} viewBox="0 0 180 126">
        <Ellipse cx="90" cy="66" rx="84" ry="58" fill={colors.primarySoft} />
        <Circle cx="126" cy="38" r="17" fill={colors.star} />
        <G fill={colors.white}>
          <Ellipse cx="48" cy="34" rx="17" ry="7" />
          <Ellipse cx="60" cy="29" rx="11" ry="7" />
        </G>
        <Path d="M10 84 C30 76 50 76 70 84 S110 92 130 84 160 78 170 84 C160 112 126 124 90 124 S20 112 10 84 Z" fill="#BDB2FF" />
        <Path d="M16 96 C36 88 56 90 76 97 S120 104 164 94 C150 116 122 124 90 124 S30 116 16 96 Z" fill={colors.primary} />
      </Svg>
      <Bobbing style={{ position: 'absolute', left: width * 0.3, top: width * 0.2 }}><Bangka size={width * 0.36} /></Bobbing>
    </View>
  );
}

const CONFETTI = [[14, 30, colors.star], [30, 10, colors.rose], [58, 4, colors.success], [92, 8, colors.accent], [112, 28, colors.star], [120, 62, colors.rose], [8, 66, colors.primary], [22, 96, colors.success], [106, 94, colors.primary]] as const;

/** Confetti around good news (driver found, trip done, order paid). */
export function Confetti({ children }: { children: ReactNode }) {
  return (
    <View className="h-32 w-32 items-center justify-center">
      <View style={{ position: 'absolute' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={128} height={110} viewBox="0 0 128 110">
          {CONFETTI.map(([x, y, fill], i) => i % 2 ? <Circle key={i} cx={x} cy={y} r={4} fill={fill} /> : <Rect key={i} x={x - 4} y={y - 4} width={9} height={6} rx={2} fill={fill} rotation={i * 25} originX={x} originY={y} />)}
        </Svg>
      </View>
      {children}
    </View>
  );
}
