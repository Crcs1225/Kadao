import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { CarFront, ChevronRight, Hotel, PartyPopper, Route, UserCheck, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Card, IconTile, Text, TextButton, type Tone } from '@/components/ui';
import { cn } from '@/lib/cn';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { mobileRoute } from '@/lib/routes';

export type Booking = FunctionReturnType<typeof api.myBookings.list>['rows'][number];

export const BOOKING_KIND: Record<Booking['type'], { Icon: LucideIcon; tone: Tone }> = {
  ride: { Icon: CarFront, tone: 'primary' }, tour: { Icon: Route, tone: 'success' }, stay: { Icon: Hotel, tone: 'pink' },
  restaurant: { Icon: UtensilsCrossed, tone: 'warning' }, event: { Icon: PartyPopper, tone: 'pink' }, guide: { Icon: UserCheck, tone: 'accent' },
};

/**
 * One booking of any kind, in its service's color, with what to do next. `compact` fits beside the time column of
 * Trips; `when` adds its date; `faded` is for a booking that did not happen; `button` is a follow-up like "Rate".
 */
export function BookingRow({ row, compact, when, faded, button }: {
  row: Booking; compact?: boolean; when?: string; faded?: boolean; button?: { title: string; onPress: () => void };
}) {
  const t = useT();
  const to = mobileRoute(row.href);
  const kind = BOOKING_KIND[row.type];
  return (
    <Card onPress={to ? () => router.push(to) : undefined} className={cn('flex-row items-center', compact ? 'gap-3 p-3' : 'gap-4 p-4', faded && 'opacity-60')}>
      <IconTile Icon={kind.Icon} tone={kind.tone} size={compact ? 42 : 52} />
      <Box className="min-w-0 flex-1 gap-1">
        <Text weight="bold" numberOfLines={2}>{row.title}</Text>
        {when ? <Text className="text-xs text-muted">{when}</Text> : null}
        <Text className="text-xs text-muted" numberOfLines={2}>{row.detail}</Text>
        <Box className="flex-row flex-wrap items-center gap-2">
          {/* Something to pay matters more than the status: amber, in its place. */}
          <Badge label={t(row.action ?? row.status)} tone={row.action ? 'warning' : row.tone} />
          {row.amount !== null ? <Text weight="semibold" className="text-sm">{pesoExact(row.amount)}</Text> : null}
        </Box>
        {button ? <Box className="-ml-2 flex-row"><TextButton title={button.title} onPress={button.onPress} /></Box> : null}
      </Box>
      {to && !compact ? <ChevronRight size={18} color={colors.faint} /> : null}
    </Card>
  );
}
