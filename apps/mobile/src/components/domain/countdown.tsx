import { colors } from '@kadao/ui';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Text } from '@/components/ui';

export function CountdownRing({ seconds, fraction, size = 132 }: { seconds: number; fraction: number; size?: number }) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = seconds <= 10 ? colors.danger : colors.primary;
  return (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.line} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - fraction)} strokeLinecap="round" />
      </Svg>
      <Text weight="extrabold" className="text-4xl" style={{ color }}>
        {seconds}
      </Text>
      <Text weight="semibold" className="text-xs text-muted">
        seconds
      </Text>
    </View>
  );
}
