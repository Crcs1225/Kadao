import { Text as RNText, type TextProps } from 'react-native';

import { cn } from '@/lib/cn';

type Weight = 'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold';

/** On native every Plus Jakarta Sans weight is its own font family, so weight is a prop, not `font-bold`. */
export const FONT: Record<Weight, string> = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
};

export function Text({ weight = 'regular', className, style, ...props }: TextProps & { weight?: Weight; className?: string }) {
  return <RNText {...props} className={cn('text-ink', className)} style={[{ fontFamily: FONT[weight] }, style]} />;
}

/** Uppercase UI label (design system: 600–700, tracking-wider). */
export function Label({ className, ...props }: TextProps & { className?: string }) {
  return <Text weight="bold" {...props} className={cn('text-[11px] uppercase tracking-wider text-muted', className)} />;
}
