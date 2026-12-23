import { colors } from '@kadao/ui';
import { Image } from 'expo-image';
import { Inbox, Star, type LucideIcon } from 'lucide-react-native';


import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';

import { Button } from './controls';
import { Box, Avatar as GAvatar, AvatarFallbackText, Icon as GIcon } from './gluestack';
import { enterStep, MotionView } from './motion';
import { Text } from './text';

export function RatingPill({ value, count, glass }: { value: number; count?: number; glass?: boolean }) {
  const t = useT();
  return (
    <Box className={cn('flex-row items-center gap-1 self-start rounded-full px-2 py-1', glass ? 'bg-white/90' : 'bg-cream')}>
      <Star size={12} color={colors.star} fill={colors.star} />
      <Text weight="bold" className="text-[11px]">
        {value > 0 ? value.toFixed(1) : t('New')}
      </Text>
      {count !== undefined ? <Text className="text-[11px] text-muted">({count})</Text> : null}
    </Box>
  );
}

/** Initials in a soft circle (gluestack Avatar). */
export function Avatar({ name, size = 48, photoUrl }: { name: string; size?: number; photoUrl?: string | null }) {
  return (
    <GAvatar className="border-2 border-white shadow-soft" style={{ width: size, height: size }}>
      <AvatarFallbackText style={{ fontSize: size * 0.34 }}>{name}</AvatarFallbackText>
      {photoUrl ? <Image source={{ uri: photoUrl }} contentFit="cover" style={{ position: 'absolute', width: size - 4, height: size - 4, borderRadius: size / 2 }} /> : null}
    </GAvatar>
  );
}

/** Empty list, in its own card: icon in a soft circle, title, line of help and an optional action. */
export function EmptyState({
  title,
  body,
  Icon = Inbox,
  action,
  onAction,
  inset = true,
}: {
  title: string;
  body?: string;
  Icon?: LucideIcon;
  /** A button: its title (with `onAction`), or both together. */
  action?: string | { title: string; onPress: () => void };
  onAction?: () => void;
  /** Off when the box around it already has the page's side padding. */
  inset?: boolean;
}) {
  const button = typeof action === 'string' ? (onAction ? { title: action, onPress: onAction } : null) : action ?? null;
  return (
    <MotionView entering={enterStep(1)} className={cn('items-center rounded-card border border-line bg-white px-6 py-10 shadow-soft', inset && 'mx-6')}>
      <Box className="h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-accent/40 shadow-soft">
        <GIcon as={Icon} className="h-8 w-8 text-on-accent" />
      </Box>
      <Text weight="bold" className="mt-4 text-center text-base">
        {title}
      </Text>
      {body ? <Text className="mt-1.5 text-center text-sm leading-5 text-muted">{body}</Text> : null}
      {button ? <Button title={button.title} variant="outline" className="mt-5 self-stretch" onPress={button.onPress} /> : null}
    </MotionView>
  );
}
