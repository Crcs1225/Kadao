import { colors } from '@kadao/ui';
import { Info, Star } from 'lucide-react-native';
import { View } from 'react-native';

import { cn } from '@/lib/cn';
import { pesoExact } from '@/lib/format';

import { Divider } from './controls';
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

function Row({ label, hint, value, strong }: { label: string; hint?: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row items-start justify-between py-1.5">
      <View className="flex-1 pr-3">
        <Text weight={strong ? 'bold' : 'medium'} className={strong ? 'text-base' : 'text-sm text-muted'}>
          {label}
        </Text>
        {hint ? <Text className="mt-0.5 text-xs text-faint">{hint}</Text> : null}
      </View>
      <Text weight={strong ? 'extrabold' : 'semibold'} className={strong ? 'text-xl text-primary' : 'text-sm'}>
        {value}
      </Text>
    </View>
  );
}

/**
 * The money rule made visible: TODA fare is cash to the driver, the booking fee is paid online.
 * Amounts always come from the server quote.
 */
export function FareBreakdown({
  fare,
  bookingFee,
  total,
  creditApplied = 0,
  overtime = 0,
  kind = 'ride',
  note = true,
}: {
  fare: number;
  bookingFee: number;
  total: number;
  creditApplied?: number;
  /** Confirmed tour overtime, cash to the driver. */
  overtime?: number;
  kind?: 'ride' | 'tour';
  note?: boolean;
}) {
  return (
    <View>
      <Row label={kind === 'tour' ? 'Tour package' : 'TODA Base Fare'} hint="Cash to driver after the trip" value={pesoExact(fare)} />
      {overtime > 0 ? <Row label="Overtime (confirmed)" hint="Cash to driver" value={pesoExact(overtime)} /> : null}
      <Row label={kind === 'tour' ? 'Tour service fee' : 'Booking Fee'} hint="Paid online (GCash / Maya)" value={pesoExact(bookingFee)} />
      {creditApplied > 0 ? <Row label="Credit applied" value={`−${pesoExact(creditApplied)}`} /> : null}
      <Divider />
      <Row label={creditApplied > 0 ? 'Total after credit' : 'Total'} value={pesoExact(total + overtime - creditApplied)} strong />
      {note ? (
        <View className="mt-3 flex-row gap-2 rounded-2xl bg-primary-soft p-3">
          <Info size={16} color={colors.primary} />
          <Text className="flex-1 text-xs text-primary">TODA official rates applied. Pay the booking fee online and the fare in cash to your driver.</Text>
        </View>
      ) : null}
    </View>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <View className="items-center px-10 py-16">
      <Text weight="bold" className="text-center text-base">
        {title}
      </Text>
      {body ? <Text className="mt-2 text-center text-sm text-muted">{body}</Text> : null}
    </View>
  );
}
