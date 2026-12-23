import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import { parsePesos } from '@kadao/core';
import { diagonal, gradients } from '@kadao/ui';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { useSubmit } from '@kadao/ui/use-submit';
import { LinearGradient } from 'expo-linear-gradient';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { ArrowDownLeft, ArrowUpRight, History, RotateCcw, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  enterStep,
  GlassCard,
  Header,
  Icon,
  InfoNote,
  Label,
  LabeledInput,
  ListSkeleton,
  MotionView,
  OptionRow,
  Screen,
  SectionCard,
  Text,
} from '@/components/ui';
import { ReceiptButton } from '@/features/booking/receipt-button';
import { errorMessage, pesoExact, shortDateTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

type Payout = 'gcash' | 'maya' | 'bank';
const PAYOUT: Record<Payout, string> = { gcash: 'GCash', maya: 'Maya', bank: 'Bank' };
const REQUEST_STATUS: Record<string, { label: string; tone: 'primary' | 'success' | 'danger' | 'neutral' }> = {
  requested: { label: 'Waiting', tone: 'primary' },
  sent: { label: 'Sent', tone: 'success' },
  rejected: { label: 'Not approved', tone: 'danger' },
};

/** Kadao credit (from cancellations and promos), its history, and cash-out requests to GCash, Maya or a bank. */
export function WalletScreen() {
  const t = useT();
  const { pending: busy, error, setError, run } = useSubmit(errorMessage);
  const w = useQuery(api.refunds.mine, {});
  const history = usePaginatedQuery(api.refunds.historyPage, {}, { initialNumItems: 20 });
  const confirmation = useMoneyConfirmation();
  const request = useKeyedMutation(api.refunds.request);
  const walletRefunds = useQuery(api.refundTransfers.mine, {});
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Payout>('gcash');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  if (w === undefined)
    return (
      <Screen header={<Header title="Wallet" />}>
        <ListSkeleton />
      </Screen>
    );
  const cashable = w.cashable;
  const hasOpen = w.requests.some((r) => r.status === 'requested');
  const centavos = parsePesos(amount, { allowZero: false });

  async function send() {
    if (hasOpen) return;
    if (centavos === null) return setError(t('Enter an amount in pesos.'));
    if (centavos > cashable) return setError(t('That amount exceeds the credit you can cash out.'));
    const submitted = await run('cash-out', () => request({ amount: centavos, reason, payout: { method, accountName, accountNumber } }));
    if (submitted) {
      setSent(true);
      setOpen(false);
      setAmount('');
      setReason('');
    }
  }

  return (
    <Screen header={<Header title="Wallet" />}>
      <View className="gap-4 px-6">
        <MotionView entering={enterStep(0)}>
          <LinearGradient colors={[...gradients.ride]} start={diagonal.start} end={diagonal.end} style={{ borderRadius: 28, padding: 6 }}>
            <GlassCard tone="clear" className="rounded-card-lg">
              <View className="gap-1 p-5">
                <View className="flex-row items-center gap-2">
                  <Icon as={Wallet} size="md" className="text-white" />
                  <Text weight="semibold" className="text-xs uppercase tracking-widest text-white/80">
                    Kadao credit
                  </Text>
                </View>
                <Text weight="extrabold" className="text-4xl tracking-tight text-white">
                  {pesoExact(w.balance)}
                </Text>
                <Text className="text-xs text-white/80">From cancelled bookings and promos. Pays for rides, and Kadao’s fee on tours, stays and orders.</Text>
                <View className="mt-2 flex-row items-center justify-between gap-2 border-t border-white/30 pt-2">
                  <Text className="flex-1 text-xs text-white/80">{t('Available to cash out')}</Text>
                  <Text weight="bold" className="text-white">{pesoExact(w.cashable)}</Text>
                </View>
                {w.promo > 0 ? (
                  <Text className="text-xs text-white/80">{t('{amount} is promo credit. It is used first and cannot be cashed out.', { amount: pesoExact(w.promo) })}</Text>
                ) : null}
              </View>
            </GlassCard>
          </LinearGradient>
        </MotionView>

        {sent ? <InfoNote tone="success">{t('Cash-out request sent. You will get a notification after it is processed.')}</InfoNote> : null}
        {!open && w.cashable > 0 && !hasOpen ? (
          <Button
            title="Cash out credit"
            variant="outline"
            icon={<Icon as={ArrowUpRight} size="sm" className="text-ink" />}
            onPress={() => {
              setOpen(true);
              setSent(false);
              setError(null);
            }}
          />
        ) : null}
        {hasOpen ? <InfoNote tone="warning">{t('You have a pending cash-out request.')}</InfoNote> : null}
        {open ? (
          <SectionCard Icon={ArrowUpRight} title="Cash out" index={1}>
            <LabeledInput label={t('Amount in pesos')} placeholder={t('Up to {amount}', { amount: pesoExact(w.cashable) })} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" editable={!busy} />
            <View className="gap-2">
              {(Object.keys(PAYOUT) as Payout[]).map((m) => (
                <OptionRow key={m} title={PAYOUT[m]} selected={method === m} disabled={busy} onPress={() => setMethod(m)} />
              ))}
            </View>
            <LabeledInput label={t('Account name')} value={accountName} onChangeText={setAccountName} maxLength={80} editable={!busy} />
            <LabeledInput label={t(method === 'bank' ? 'Bank and account number' : 'Mobile number')} value={accountNumber} onChangeText={setAccountNumber} maxLength={40} editable={!busy} />
            <LabeledInput label={t('Reason')} placeholder={t('For example, leaving Bolinao')} value={reason} onChangeText={setReason} maxLength={500} editable={!busy} />
            {error ? <InfoNote tone="error">{error}</InfoNote> : null}
            <Button
              title="Send request"
              loading={busy}
              disabled={!amount || !accountName.trim() || !accountNumber.trim() || reason.trim().length < 3 || hasOpen}
              onPress={() => {
                if (centavos === null || centavos > cashable) { void send(); return; }
                confirmation.confirm({
                  title: t('Confirm cash-out request'),
                  message: t('Kadao will review your request to send {amount} to {name} ({account}) via {method}.', {
                    amount: pesoExact(centavos), name: accountName.trim(), account: accountNumber.trim(), method: t(PAYOUT[method]),
                  }),
                  confirmLabel: t('Request cash-out'),
                }, () => { void send(); });
              }}
            />
            <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
          </SectionCard>
        ) : null}

        {walletRefunds?.length ? (
          <SectionCard Icon={RotateCcw} title="Refunds to GCash or Maya" tone="success">
            {walletRefunds.map((r, i) => (
              <View key={r._id} className={`gap-1 py-2 ${i > 0 ? 'border-t border-line' : ''}`}>
                <View className="flex-row items-center justify-between gap-3">
                  <Text weight="bold" className="flex-1">
                    {pesoExact(r.amount)} to {PAYOUT[r.method]}
                  </Text>
                  <Badge label={r.status === 'sent' ? 'Sent' : 'Being sent'} tone={r.status === 'sent' ? 'success' : 'primary'} />
                </View>
                <Text className="text-xs text-muted">
                  {r.reason}
                  {r.reference ? ` · reference ${r.reference}` : ''}
                </Text>
              </View>
            ))}
          </SectionCard>
        ) : null}

        {w.requests.length ? (
          <View className="gap-2">
            <Label>Cash-out requests</Label>
            {w.requests.map((r) => {
              const s = REQUEST_STATUS[r.status] ?? REQUEST_STATUS.requested!;
              return (
                <Card key={r._id} className="gap-1">
                  <View className="flex-row items-center justify-between gap-3">
                    <Text weight="bold" className="flex-1">
                      {pesoExact(r.amount)} to {PAYOUT[r.method]}
                    </Text>
                    <Badge label={s.label} tone={s.tone} />
                  </View>
                  <Text className="text-xs text-muted">
                    {shortDateTime(r.at)}
                    {r.paymentRef ? ` · ref ${r.paymentRef}` : ''}
                  </Text>
                  {r.note ? <Text className="text-sm">{r.note}</Text> : null}
                  {r.status === 'sent' && r.paymentRef ? <ReceiptButton kind="cashout" transactionId={r._id} /> : null}
                </Card>
              );
            })}
          </View>
        ) : null}

        <SectionCard Icon={History} title={t('Credit history')} tone="accent">
          {history.status === 'LoadingFirstPage' ? <ListSkeleton /> : null}
          {history.status !== 'LoadingFirstPage' && history.results.length === 0 ? <Text className="text-sm text-muted">{t('No credit activity yet.')}</Text> : null}
          {history.results.map((h, i) => (
            <View key={h._id} className={`flex-row items-start justify-between gap-3 py-2 ${i > 0 ? 'border-t border-line' : ''}`}>
              <View className={`h-9 w-9 items-center justify-center rounded-full ${h.amount < 0 ? 'bg-cream' : 'bg-success-soft'}`}>
                <Icon as={h.amount < 0 ? ArrowUpRight : ArrowDownLeft} size="sm" className={h.amount < 0 ? 'text-muted' : 'text-success'} />
              </View>
              <View className="flex-1">
                <Text className="text-sm">{t(h.label)}</Text>
                <Text className="text-xs text-muted">{shortDateTime(h.at)}</Text>
              </View>
              <Text weight="bold" className={h.amount < 0 ? 'text-ink' : 'text-success'}>
                {h.amount < 0 ? '−' : '+'}
                {pesoExact(Math.abs(h.amount))}
              </Text>
            </View>
          ))}
          {history.status === 'CanLoadMore' || history.status === 'LoadingMore' ? (
            <Button title="Show older" variant="ghost" loading={history.status === 'LoadingMore'} onPress={() => history.loadMore(20)} />
          ) : null}
        </SectionCard>
      </View>
      {confirmation.dialog}
    </Screen>
  );
}
