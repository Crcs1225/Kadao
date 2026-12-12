import { colors } from '@kadao/ui';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { cn } from '@/lib/cn';

import { Badge } from './controls';
import { Card, Divider, Icon as GIcon, Pressable as GPressable } from './gluestack';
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

/** Settings-style group: a titled white card with hairlines between rows (gluestack Card + Divider). */
export function MenuGroup({ title, children }: { title?: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View className="gap-2">
      {title ? (
        <Text weight="bold" accessibilityRole="header" className="px-1 text-xs uppercase tracking-wider text-muted">
          {title}
        </Text>
      ) : null}
      <Card className="gap-0 p-0">
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? <Divider className="ml-16" /> : null}
            {row}
          </Fragment>
        ))}
      </Card>
    </View>
  );
}

const NEUTRAL = { box: 'bg-cream', icon: colors.muted };

/** One tappable row: coloured icon tile, label, optional hint, then a chevron or a badge ("Soon"). */
export function MenuRow({
  Icon,
  label,
  hint,
  badge,
  tone = 'neutral',
  danger,
  onPress,
}: {
  Icon: LucideIcon;
  label: string;
  hint?: string;
  badge?: string;
  tone?: Tone | 'neutral';
  danger?: boolean;
  onPress?: () => void;
}) {
  const t = danger ? TONE.danger : tone === 'neutral' ? NEUTRAL : TONE[tone];
  return (
    <GPressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      className="min-h-16 flex-row items-center gap-4 px-4 py-3 data-[active=true]:bg-cream">
      <View className={cn('h-10 w-10 items-center justify-center rounded-input', t.box)}>
        <Icon size={20} color={t.icon} />
      </View>
      <View className="min-w-0 flex-1">
        <Text weight="semibold" className={cn('text-[15px]', danger && 'text-danger')}>
          {label}
        </Text>
        {hint ? <Text className="text-xs text-muted">{hint}</Text> : null}
      </View>
      {badge ? <Badge label={badge} tone="neutral" /> : onPress ? <GIcon as={ChevronRight} size="md" className="text-faint" /> : null}
    </GPressable>
  );
}
