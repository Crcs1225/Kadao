import { api } from '@kadao/backend/api';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { Banknote, ReceiptText } from 'lucide-react-native';
import { useState } from 'react';

import { Badge, Chip, InfoNote, LoadingState, SectionCard, SummaryRow, Text } from '@/components/ui';
import { HStack } from '@/components/ui/gluestack';
import { pesoExact, shortDateTime } from '@/lib/format';
import { useTenant } from '@/lib/session';

import { AdminPage, AdminWebButton, QueueList } from './admin-page';
import { DailyChart } from './daily-chart';

type PaymentStatus = 'submitted' | 'confirmed' | 'rejected' | 'returned';
const FILTERS: Record<PaymentStatus, string> = {
  submitted: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected', returned: 'Returned',
};
const paidCount = (value: number) => value + (value === 1 ? ' paid booking' : ' paid bookings');

export function AdminPaymentsScreen() {
  const { onDate } = useTenant();
  const [filter, setFilter] = useState<PaymentStatus>('submitted');
  const sales = useQuery(api.sales.summary, { days: 7, onDate });
  const payments = usePaginatedQuery(api.manualPayments.page, { status: filter }, { initialNumItems: 10 });

  return (
    <AdminPage title="Payments">
      <SectionCard Icon={Banknote} title="Ride and tour payments" hint="Last 7 days">
        {sales ? (
          <>
            <SummaryRow label="Collected online" value={pesoExact(sales.totals.collectedOnline)} />
            <SummaryRow label="Refunded" value={pesoExact(sales.totals.refunded)} />
            <DailyChart points={sales.trend.map((day) => ({ date: day.date, value: day.bookings }))}
              formatValue={paidCount} empty="No ride or tour payments recorded in this period." />
            {sales.limited ? <InfoNote tone="warning">Totals are limited to the records checked. Use the web console for the full transaction list.</InfoNote> : null}
          </>
        ) : <LoadingState label="Loading payments..." />}
      </SectionCard>
      <Text weight="bold" accessibilityRole="header" className="text-lg">QR payment submissions</Text>
      <HStack className="flex-wrap gap-2">
        {(Object.keys(FILTERS) as PaymentStatus[]).map((status) => (
          <Chip key={status} label={FILTERS[status]} selected={status === filter} onPress={() => setFilter(status)} />
        ))}
      </HStack>
      <QueueList status={payments.status} count={payments.results.length} empty="No submissions in this group." loadMore={() => payments.loadMore(10)}>
        {payments.results.map((payment) => (
          <SectionCard key={payment._id} Icon={ReceiptText} title={payment.what}
            right={<Badge label={FILTERS[payment.status]} tone={payment.status === 'confirmed' ? 'success' : 'neutral'} />}>
            <SummaryRow label={payment.methodName} value={pesoExact(payment.amount)} strong />
            <Text className="text-sm text-muted">{payment.customer?.name ?? 'Customer'} / {shortDateTime(payment.submittedAt)}</Text>
            <Text selectable className="text-sm">Reference {payment.reference}</Text>
          </SectionCard>
        ))}
      </QueueList>
      <AdminWebButton path="/admin/payments" title="Verify payments in the web console" />
      <AdminWebButton path="/admin/refunds" title="Open refunds in the web console" />
    </AdminPage>
  );
}
