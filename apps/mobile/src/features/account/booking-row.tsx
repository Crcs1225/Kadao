import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { CarFront, ChevronRight, Hotel, PartyPopper, Route, UserCheck, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Card, IconTile, Text, type Tone } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { mobileRoute } from '@/lib/routes';

export type Booking = FunctionReturnType<typeof api.myBookings.list>['rows'][number];

const KIND: Record<Booking['type'], { Icon: LucideIcon; tone: Tone }> = {
  ride: { Icon: CarFront, tone: 'primary' }, tour: { Icon: Route, tone: 'success' }, stay: { Icon: Hotel, tone: 'pink' },
  restaurant: { Icon: UtensilsCrossed, tone: 'warning' }, event: { Icon: PartyPopper, tone: 'pink' }, guide: { Icon: UserCheck, tone: 'accent' },
};

/** One booking of any kind, in its service's color, with what to do next. */
export function BookingRow({ row }: { row: Booking }) {
  const to = mobileRoute(row.href);
  const kind = KIND[row.type];
  return (
    <Card onPress={to ? () => router.push(to) : undefined} className="flex-row items-center gap-4 p-4">
      <IconTile Icon={kind.Icon} tone={kind.tone} size={52} />
      <Box className="flex-1 gap-1">
        <Text weight="bold" numberOfLines={2}>{row.title}</Text>
        <Text className="text-xs text-muted" numberOfLines={2}>{row.detail}</Text>
        <Box className="flex-row flex-wrap items-center gap-2">
          <Badge label={row.status} tone={row.tone} />
          {row.amount !== null ? <Text weight="semibold" className="text-sm">{pesoExact(row.amount)}</Text> : null}
        </Box>
        {row.action ? <Text weight="bold" className="text-sm text-primary">{row.action}</Text> : null}
      </Box>
      {to ? <ChevronRight size={18} color={colors.faint} /> : null}
    </Card>
  );
}
