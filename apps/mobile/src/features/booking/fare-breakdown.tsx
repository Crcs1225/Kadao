import { View } from 'react-native';

import { Divider, InfoNote, SummaryRow } from '@/components/ui';
import { pesoExact } from '@/lib/format';

/**
 * The money rule made visible: the fare is cash to the driver, the booking fee is paid online.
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
      <SummaryRow label={kind === 'tour' ? 'Tour package' : 'Base fare'} hint="Cash to driver after the trip" value={pesoExact(fare)} />
      {overtime > 0 ? <SummaryRow label="Overtime (confirmed)" hint="Cash to driver" value={pesoExact(overtime)} /> : null}
      <SummaryRow label={kind === 'tour' ? 'Tour service fee' : 'Booking fee'} hint="Paid online (GCash / Maya)" value={pesoExact(bookingFee)} />
      {creditApplied > 0 ? <SummaryRow label="Credit applied" value={`−${pesoExact(creditApplied)}`} /> : null}
      <Divider />
      <SummaryRow label={creditApplied > 0 ? 'Total after credit' : 'Total'} value={pesoExact(total + overtime - creditApplied)} strong />
      {note ? <InfoNote className="mt-3">Official town rates. Pay the booking fee online and the fare in cash to your driver.</InfoNote> : null}
    </View>
  );
}
