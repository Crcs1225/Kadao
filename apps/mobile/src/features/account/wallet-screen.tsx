import { api } from '@kadao/backend/api';
import { parsePesos } from '@kadao/core';
import { colors } from '@kadao/ui';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Chip, Header, Input, Label, Loading, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact, shortDateTime } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';

type Payout = 'gcash' | 'maya' | 'bank';
const PAYOUT: Record<Payout, string> = { gcash: 'GCash', maya: 'Maya', bank: 'Bank' };
const REQUEST_STATUS: Record<string, { label: string; tone: 'primary' | 'success' | 'danger' | 'neutral' }> = {
  requested: { label: 'Waiting', tone: 'primary' }, sent: { label: 'Sent', tone: 'success' }, rejected: { label: 'Not approved', tone: 'danger' },
};

/** Kadao credit (from cancellations and promos), its history, and cash-out requests to GCash, Maya or a bank. */
export function WalletScreen() {
  const w = useQuery(api.refunds.mine, {});
  const history = usePaginatedQuery(api.refunds.historyPage, {}, { initialNumItems: 20 });
  const request = useKeyedMutation(api.refunds.request);
  const walletRefunds = useQuery(api.refundTransfers.mine, {});
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Payout>('gcash');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  if (w === undefined) return <Screen header={<Header title="Wallet" />}><Loading /></Screen>;
  const hasOpen = w.requests.some((r) => r.status === 'requested');
  const centavos = parsePesos(amount, { allowZero: false });

  async function send() {
    if (centavos === null) return setError('Enter the amount in pesos, e.g. 150.');
    setBusy(true);
    setError(null);
    try {
      await request({ amount: centavos, reason, payout: { method, accountName, accountNumber } });
      setSent(true);
      setOpen(false);
      setAmount('');
      setReason('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<Header title="Wallet" />}>
      <View className="gap-4 px-6">
        <Card className="flex-row items-center gap-4">
          <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft"><Wallet size={22} color={colors.primary} /></View>
          <View className="flex-1">
            <Label>Kadao credit</Label>
            <Text weight="extrabold" className="text-2xl">{pesoExact(w.balance)}</Text>
            <Text className="text-xs text-muted">From cancelled bookings and promos. Pays for rides, and Kadao’s fee on tours, stays and orders.</Text>
            {w.promo > 0 ? <Text className="text-xs text-muted">{pesoExact(w.promo)} is promo credit: it is used first on bookings and cannot be cashed out.</Text> : null}
          </View>
        </Card>

        {sent ? <Text className="text-sm text-success">Cash-out request sent. The Kadao accountant sends it and you get a notification.</Text> : null}
        {!open && w.cashable > 0 && !hasOpen ? <Button title="Cash out credit" variant="outline" onPress={() => { setOpen(true); setSent(false); }} /> : null}
        {hasOpen ? <Text className="text-sm text-muted">You have a cash-out request waiting. You can ask again once it is answered.</Text> : null}
        {open ? (
          <Card className="gap-3">
            <Label>Cash out</Label>
            <Input placeholder={`Amount in pesos (up to ${pesoExact(w.cashable)})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="Amount" />
            <View className="flex-row gap-2">{(Object.keys(PAYOUT) as Payout[]).map((m) => <Chip key={m} label={PAYOUT[m]} selected={method === m} onPress={() => setMethod(m)} />)}</View>
            <Input placeholder="Account name" value={accountName} onChangeText={setAccountName} maxLength={80} accessibilityLabel="Account name" />
            <Input placeholder={method === 'bank' ? 'Bank and account number' : 'Mobile number'} value={accountNumber} onChangeText={setAccountNumber} maxLength={40} accessibilityLabel="Account number" />
            <Input placeholder="Reason (e.g. leaving Bolinao)" value={reason} onChangeText={setReason} maxLength={500} accessibilityLabel="Reason" />
            {error ? <Text className="text-sm text-danger">{error}</Text> : null}
            <Button title="Send request" loading={busy} disabled={!amount || !accountName || !accountNumber || reason.trim().length < 3} onPress={() => void send()} />
            <Button title="Back" variant="ghost" onPress={() => setOpen(false)} />
          </Card>
        ) : null}

        {walletRefunds?.length ? (
          <View className="gap-2">
            <Label>Refunds to GCash or Maya</Label>
            {walletRefunds.map((r) => (
              <Card key={r._id} className="gap-1">
                <View className="flex-row items-center justify-between"><Text weight="bold">{pesoExact(r.amount)} to {PAYOUT[r.method]}</Text><Badge label={r.status === 'sent' ? 'Sent' : 'Being sent'} tone={r.status === 'sent' ? 'success' : 'primary'} /></View>
                <Text className="text-xs text-muted">{r.reason}{r.reference ? ` · reference ${r.reference}` : ''}</Text>
              </Card>
            ))}
          </View>
        ) : null}

        {w.requests.length ? (
          <View className="gap-2">
            <Label>Cash-out requests</Label>
            {w.requests.map((r) => {
              const s = REQUEST_STATUS[r.status] ?? REQUEST_STATUS.requested!;
              return (
                <Card key={r._id} className="gap-1">
                  <View className="flex-row items-center justify-between"><Text weight="bold">{pesoExact(r.amount)} to {PAYOUT[r.method]}</Text><Badge label={s.label} tone={s.tone} /></View>
                  <Text className="text-xs text-muted">{shortDateTime(r.at)}{r.paymentRef ? ` · ref ${r.paymentRef}` : ''}</Text>
                  {r.note ? <Text className="text-sm">{r.note}</Text> : null}
                </Card>
              );
            })}
          </View>
        ) : null}

        <View className="gap-2">
          <Label>Credit history</Label>
          {history.status !== 'LoadingFirstPage' && history.results.length === 0 ? <Text className="text-sm text-muted">No credit yet.</Text> : null}
          {history.results.map((h) => (
            <View key={h._id} className="flex-row items-center justify-between border-b border-line py-2">
              <View className="flex-1">
                <Text className="text-sm">{h.label}</Text>
                <Text className="text-xs text-muted">{shortDateTime(h.at)}</Text>
              </View>
              <Text weight="bold" className={h.amount < 0 ? 'text-ink' : 'text-success'}>{h.amount < 0 ? '−' : '+'}{pesoExact(Math.abs(h.amount))}</Text>
            </View>
          ))}
          {history.status === 'CanLoadMore' ? <Button title="Show older" variant="ghost" onPress={() => history.loadMore(20)} /> : null}
        </View>
      </View>
    </Screen>
  );
}
