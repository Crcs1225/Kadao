import { colors } from '@kadao/ui';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { cn } from '@/lib/cn';

import { Badge } from './controls';
import { Text } from './text';

/** The website's palette, one color per service: rides blue, stays pink, food amber, tours green, guides lavender. */
export type Tone = 'primary' | 'pink' | 'warning' | 'success' | 'accent' | 'danger';
export const TONE: Record<Tone, { box: string; icon: string }> = {
  primary: { box: 'bg-primary-soft', icon: colors.primary },
  pink: { box: 'bg-pink', icon: colors.onPink },
  warning: { box: 'bg-warning-soft', icon: colors.warning },
  success: { box: 'bg-success-soft', icon: colors.success },
  accent: { box: 'bg-accent/40', icon: colors.onAccent },
  danger: { box: 'bg-danger-soft', icon: colors.danger },
};

export function IconTile({ Icon, tone, size = 44 }: { Icon: LucideIcon; tone: Tone; size?: number }) {
  return (
    <View className={cn('items-center justify-center rounded-2xl', TONE[tone].box)} style={{ width: size, height: size }}>
      <Icon size={size * 0.48} color={TONE[tone].icon} />
    </View>
  );
}

/** Round button in a header, with an optional count (notifications, cart). */
export function RoundButton({ Icon, label, count = 0, onPress }: { Icon: LucideIcon; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={count ? `${label}, ${count}` : label} onPress={onPress} className="h-11 w-11 items-center justify-center rounded-full bg-white shadow-soft active:opacity-80">
      <Icon size={20} color={colors.ink} />
      {count > 0 ? (
        <View className="absolute -right-1 -top-1 min-w-5 items-center rounded-full border-2 border-white bg-primary px-1">
          <Text weight="bold" className="text-[10px] text-white">{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A line in an Account page. */
export function MenuRow({ Icon, label, tone = 'primary', hint, onPress }: { Icon: LucideIcon; label: string; tone?: Tone; hint?: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={!onPress} className="min-h-16 flex-row items-center gap-4 rounded-card border border-line bg-white px-4 active:opacity-80">
      <IconTile Icon={Icon} tone={tone} size={40} />
      <Text weight="semibold" className={cn('flex-1', tone === 'danger' && 'text-danger')}>{label}</Text>
      {hint ? <Badge label={hint} tone="neutral" /> : <ChevronRight size={18} color={colors.faint} />}
    </Pressable>
  );
}
