import { colors } from '@kadao/ui';
import { Info } from 'lucide-react-native';
import { View } from 'react-native';

import { Divider, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';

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
