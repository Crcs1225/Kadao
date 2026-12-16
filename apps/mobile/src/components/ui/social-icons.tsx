import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/** Facebook's own logo. */
export function FacebookLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={11.5} fill="#FFFFFF" />
      <Path fill="#0866FF" d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </Svg>
  );
}

/** Instagram's own logo. */
export function InstagramLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="instagram-logo" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#FFD600" />
          <Stop offset="0.3" stopColor="#FF7A00" />
          <Stop offset="0.55" stopColor="#FF0069" />
          <Stop offset="1" stopColor="#7638FA" />
        </LinearGradient>
      </Defs>
      <Rect width={24} height={24} rx={6} fill="url(#instagram-logo)" />
      <Rect x={4.5} y={4.5} width={15} height={15} rx={4.5} fill="none" stroke="#FFFFFF" strokeWidth={1.8} />
      <Circle cx={12} cy={12} r={3.6} fill="none" stroke="#FFFFFF" strokeWidth={1.8} />
      <Circle cx={16.4} cy={7.6} r={1.1} fill="#FFFFFF" />
    </Svg>
  );
}
