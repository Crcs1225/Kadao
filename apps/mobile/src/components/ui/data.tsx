import { colors } from '@kadao/ui';
import { Star } from 'lucide-react-native';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { Button } from './controls';
import { BeachScene } from './illustrations';
import { Text } from './text';

export function RatingPill({ value, count, glass }: { value: number; count?: number; glass?: boolean }) {
  return (
    <View className={cn('flex-row items-center gap-1 self-start rounded-full px-2 py-1', glass ? 'bg-white/90' : 'bg-cream')}>
      <Star size={12} color={colors.star} fill={colors.star} />
      <Text weight="bold" className="text-[11px]">
        {value.toFixed(1)}
      </Text>
      {count !== undefined ? <Text className="text-[11px] text-muted">({count})</Text> : null}
    </View>
  );
}

export function Avatar({ name, size = 48 }: { name: string; size?: number }) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <View className="items-center justify-center rounded-full bg-accent/30" style={{ width: size, height: size }}>
      <Text weight="bold" className="text-primary" style={{ fontSize: size * 0.36 }}>
        {initials}
      </Text>
    </View>
  );
}

export function EmptyState({ title, body, action, onAction }: { title: string; body?: string; action?: string; onAction?: () => void }) {
  return (
    <View className="items-center px-10 py-10">
      <BeachScene />
      <Text weight="bold" className="mt-4 text-center text-lg">
        {title}
      </Text>
      {body ? <Text className="mt-2 text-center text-sm text-muted">{body}</Text> : null}
      {action ? <Button title={action} className="mt-5" onPress={onAction} /> : null}
    </View>
  );
}
