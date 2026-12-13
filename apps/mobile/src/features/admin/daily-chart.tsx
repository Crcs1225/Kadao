import { Text } from '@/components/ui';
import { Box, HStack, Pressable, VStack } from '@/components/ui/gluestack';
import { useState } from 'react';

const weekday = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'Asia/Manila' });
const dateLabel = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });

export function DailyChart({ points, formatValue, empty }: {
  points: readonly { date: string; value: number }[];
  formatValue: (value: number) => string;
  empty: string;
}) {
  const [selectedDate, setSelectedDate] = useState<string>();
  const selected = points.find((point) => point.date === selectedDate) ?? points.at(-1);
  const peak = Math.max(1, ...points.map((point) => point.value));

  if (!selected || points.every((point) => point.value === 0)) return <Text className="text-sm text-muted">{empty}</Text>;

  return (
    <VStack className="gap-3">
      <HStack className="flex-wrap items-center justify-between gap-2" accessibilityLiveRegion="polite">
        <Text className="text-sm text-muted">{dateLabel.format(new Date(selected.date + 'T12:00:00+08:00'))}</Text>
        <Text weight="bold">{formatValue(selected.value)}</Text>
      </HStack>
      <HStack className="items-end gap-2">
        {points.map((point) => {
          const date = new Date(point.date + 'T12:00:00+08:00');
          const active = point.date === selected.date;
          return (
            <Pressable key={point.date} accessibilityRole="button" accessibilityState={{ selected: active }}
              accessibilityLabel={dateLabel.format(date) + ', ' + formatValue(point.value)}
              onPress={() => setSelectedDate(point.date)} className="min-w-0 flex-1 gap-2">
              <Box className="h-24 justify-end rounded-lg bg-cream">
                <Box className={active ? 'rounded-lg bg-primary' : 'rounded-lg bg-primary/45'}
                  style={{ height: point.value > 0 ? Math.max(3, point.value / peak * 96) : 0 }} />
              </Box>
              <Text className="text-center text-xs text-muted" numberOfLines={1}>{weekday.format(date)}</Text>
            </Pressable>
          );
        })}
      </HStack>
    </VStack>
  );
}
