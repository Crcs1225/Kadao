import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Children, Fragment, type ReactNode } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { Badge } from './controls';
import { Card, Divider, Icon as GIcon, Pressable } from './gluestack';
import { Text } from './text';

/** Settings-style group: a titled white card with hairlines between rows (gluestack Card + Divider). */
export function MenuGroup({ title, children }: { title?: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View className="gap-2">
      {title ? (
        <Text weight="bold" className="px-1 text-xs uppercase tracking-wider text-muted">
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

const ICON_TONE = {
  primary: { box: 'bg-primary-soft', icon: 'text-primary' },
  accent: { box: 'bg-accent', icon: 'text-ink' },
  pink: { box: 'bg-pink', icon: 'text-ink' },
  success: { box: 'bg-success-soft', icon: 'text-success' },
  warning: { box: 'bg-warning-soft', icon: 'text-warning' },
  danger: { box: 'bg-danger-soft', icon: 'text-danger' },
  neutral: { box: 'bg-cream', icon: 'text-muted' },
} as const;

/** One tappable row: coloured icon tile, label, optional hint, then a chevron or a "Soon" badge. */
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
  tone?: keyof typeof ICON_TONE;
  danger?: boolean;
  onPress?: () => void;
}) {
  const t = ICON_TONE[danger ? 'danger' : tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      className="min-h-16 flex-row items-center gap-4 px-4 py-3 data-[active=true]:bg-cream">
      <View className={cn('h-10 w-10 items-center justify-center rounded-input', t.box)}>
        <GIcon as={Icon} size="lg" className={t.icon} />
      </View>
      <View className="min-w-0 flex-1">
        <Text weight="semibold" className={cn('text-[15px]', danger && 'text-danger')}>
          {label}
        </Text>
        {hint ? <Text className="text-xs text-muted">{hint}</Text> : null}
      </View>
      {badge ? <Badge label={badge} tone="neutral" /> : onPress ? <GIcon as={ChevronRight} size="md" className="text-faint" /> : null}
    </Pressable>
  );
}
