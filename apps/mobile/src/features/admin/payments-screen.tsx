import { api } from '@kadao/backend/api';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useSubmit } from '@kadao/ui/use-submit';
import type { FunctionReturnType } from 'convex/server';
import { Banknote, ReceiptText } from 'lucide-react-native';
import { useState } from 'react';

import { Badge, Button, Chip, ConfirmDialog, ErrorText, InfoNote, Input, LoadingState, PhotoViewer, SectionCard, SummaryRow, Text } from '@/components/ui';
import { HStack, VStack } from '@/components/ui/gluestack';
import { errorMessage, pesoExact, shortDateTime } from '@/lib/format';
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
        {payments.results.map((payment) => <PaymentCard key={payment._id} payment={payment} />)}
      </QueueList>
      <AdminWebButton path="/admin/refunds" title="Open refunds in the web console" />
    </AdminPage>
  );
}

type Payment = FunctionReturnType<typeof api.manualPayments.page>['page'][number];
const ACTIONS = { confirm: 'Confirm payment', reject: 'Reject payment', return: 'Send back' } as const;

function PaymentCard({ payment }: { payment: Payment }) {
  const confirm = useMutation(api.manualPayments.confirm);
  const reject = useMutation(api.manualPayments.reject);
  const sendBack = useMutation(api.manualPayments.sendBack);
  const action = useSubmit(errorMessage);
  const [selected, setSelected] = useState<keyof typeof ACTIONS>();
  const [reason, setReason] = useState('');
  const paymentId = payment._id;

  async function review() {
    if (!selected) return;
    const note = reason.trim();
    await action.run(selected, () => {
      if (selected === 'confirm') return confirm({ paymentId });
      return selected === 'reject' ? reject({ paymentId, reason: note }) : sendBack({ paymentId, reason: note });
    });
    setSelected(undefined);
  }

  return (
    <SectionCard Icon={ReceiptText} title={payment.what}
      right={<Badge label={FILTERS[payment.status]} tone={payment.status === 'confirmed' ? 'success' : 'neutral'} />}>
      <SummaryRow label={payment.methodName} value={pesoExact(payment.amount)} strong />
      <Text className="text-sm text-muted">{payment.customer?.name ?? 'Customer'} / {shortDateTime(payment.submittedAt)}</Text>
      <Text selectable className="text-sm">Reference {payment.reference}</Text>
      {payment.reason ? <Text className="text-sm text-muted">{payment.reason}</Text> : null}
      {payment.proofUrl ? (
        <PhotoViewer images={[{ url: payment.proofUrl, alt: 'Submitted payment proof' }]}>
          <Text weight="bold" className="py-3 text-sm text-primary">View submitted proof</Text>
        </PhotoViewer>
      ) : null}
      {payment.status === 'submitted' ? (
        <VStack className="gap-2">
          <InfoNote>Check the amount and reference in Kadao’s receiving wallet before confirming. A screenshot alone is insufficient.</InfoNote>
          <Input accessibilityLabel="Reason for rejecting or returning payment" placeholder="Reason for rejecting or returning" value={reason}
            onChangeText={setReason} maxLength={300} editable={!action.pending} />
          {(['confirm', 'reject', 'return'] as const).map((key) => (
            <Button key={key} title={ACTIONS[key]} variant={key === 'confirm' ? 'primary' : 'outline'}
              disabled={action.pending || (key !== 'confirm' && reason.trim().length < 3)}
              onPress={() => { action.setError(null); setSelected(key); }} />
          ))}
        </VStack>
      ) : null}
      <ErrorText>{action.error}</ErrorText>
      <ConfirmDialog open={!!selected} title={selected ? ACTIONS[selected] + '?' : ''} loading={action.pending}
        message={selected ? [
          `${pesoExact(payment.amount)} via ${payment.methodName}, reference ${payment.reference}.`,
          selected === 'confirm' ? 'Confirm only if the amount and reference match money received in Kadao’s wallet.'
            : selected === 'return' ? `This starts a refund to ${payment.customer?.name ?? 'the customer'} through their original payment method. Staff still need to send it back.`
              : 'Reject if the payment did not arrive or the submission does not match the transfer.',
        ].join('\n') : undefined}
        confirmLabel={selected ? ACTIONS[selected] : 'Continue'}
        tone={selected === 'confirm' ? 'primary' : 'danger'}
        onClose={() => { if (!action.pending) setSelected(undefined); }} onConfirm={() => void review()} />
    </SectionCard>
  );
}
