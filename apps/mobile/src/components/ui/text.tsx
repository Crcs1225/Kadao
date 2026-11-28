import { Text as RNText, type TextProps } from 'react-native';

import { cn } from '@/lib/cn';

type Weight = 'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold';

/** On native every Plus Jakarta Sans weight is its own font family, so weight is a prop, not `font-bold`. */
const FONT: Record<Weight, string> = {
  regular: 'font-sans',
  medium: 'font-sans-medium',
  semibold: 'font-sans-semibold',
  bold: 'font-sans-bold',
  extrabold: 'font-sans-extrabold',
};

export function Text({ weight = 'regular', className, ...props }: TextProps & { weight?: Weight; className?: string }) {
  return <RNText {...props} className={cn('text-ink', FONT[weight], className)} />;
}

/** Uppercase UI label (design system: 600–700, tracking-wider). */
export function Label({ className, ...props }: TextProps & { className?: string }) {
  return <Text weight="bold" {...props} className={cn('text-[10px] uppercase tracking-wider text-muted', className)} />;
}
