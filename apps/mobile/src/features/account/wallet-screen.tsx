import { api } from '@kadao/backend/api';
import { parsePesos } from '@kadao/core';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react-native';
import { useState } from 'react';

import { Badge, Button, Card, Chip, ErrorText, Header, Label, LabeledInput, Loading, Screen, Text } from '@/components/ui';
import { Alert, AlertText, Box, Divider, HStack, Icon, VStack } from '@/components/ui/gluestack';
import { errorMessage, pesoExact, shortDateTime } from '@/lib/format';
import { useSubmit } from '@kadao/ui/use-submit';
import { useT } from '@/lib/i18n';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';

type Payout = 'gcash' | 'maya' | 'bank';
const PAYOUT: Record<Payout, string> = { gcash: 'GCash', maya: 'Maya', bank: 'Bank' };
const REQUEST_STATUS: Record<string, { label: string; tone: 'primary' | 'success' | 'danger' | 'neutral' }> = {
  requested: { label: 'Waiting', tone: 'primary' }, sent: { label: 'Sent', tone: 'success' }, rejected: { label: 'Not approved', tone: 'danger' },
};

/** Kadao credit (from cancellations and promos), its history, and cash-out requests to GCash, Maya or a bank. */
export function WalletScreen() {
  const t = useT();
  const { pending: busy, error, setError, run } = useSubmit(errorMessage);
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
  const [sent, setSent] = useState(false);
  if (w === undefined) return <Screen header={<Header title="Wallet" />}><Loading /></Screen>;
  const cashable = w.cashable;
  const hasOpen = w.requests.some((r) => r.status === 'requested');
  const centavos = parsePesos(amount, { allowZero: false });

  async function send() {
    if (hasOpen) return;
    if (centavos === null) return setError(t('Enter an amount in pesos.'));
    if (centavos > cashable) return setError(t('That amount exceeds the credit you can cash out.'));
    const submitted = await run('cash-out', () => request({
      amount: centavos, reason, payout: { method, accountName, accountNumber },
    }));
    if (submitted) {
      setSent(true);
      setOpen(false);
      setAmount('');
      setReason('');
    }
  }

  return (
    <Screen header={<Header title="Wallet" />}>
      <VStack className="w-full max-w-[600px] self-center gap-5 px-6">
        <Card className="gap-4 border-primary/20 bg-primary-soft">
          <HStack className="items-center gap-3">
            <Box className="h-11 w-11 items-center justify-center rounded-2xl bg-white">
              <Icon as={Wallet} size="lg" className="text-primary" />
            </Box>
            <Text weight="semibold" className="text-sm text-muted">Kadao credit</Text>
          </HStack>
          <Text weight="extrabold" className="text-4xl tracking-tight">{pesoExact(w.balance)}</Text>
          <Text className="text-sm text-muted">{t('Use credit for rides and Kadao service fees.')}</Text>
          <Divider />
          <HStack className="flex-wrap items-center justify-between gap-2">
            <Text className="text-sm text-muted">{t('Available to cash out')}</Text>
            <Text weight="bold">{pesoExact(w.cashable)}</Text>
          </HStack>
          {w.promo > 0 ? <Text className="text-xs text-muted">{t('{amount} is promo credit. It is used first and cannot be cashed out.', { amount: pesoExact(w.promo) })}</Text> : null}
          {!open && w.cashable > 0 && !hasOpen ? (
            <Button title="Cash out credit" icon={<Icon as={ArrowUpRight} size="sm" className="text-white" />}
              onPress={() => { setOpen(true); setSent(false); setError(null); }} />
          ) : null}
        </Card>

        {sent ? <Alert action="success" accessibilityLiveRegion="polite"><AlertText>{t('Cash-out request sent. You will get a notification after it is processed.')}</AlertText></Alert> : null}
        {hasOpen ? <Alert action="info"><AlertText>{t('You have a pending cash-out request.')}</AlertText></Alert> : null}
        {open ? (
          <Card className="gap-3">
            <Label>Cash out</Label>
            <LabeledInput label={t('Amount in pesos')} placeholder={t('Up to {amount}', { amount: pesoExact(w.cashable) })} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" editable={!busy} />
            <HStack className="flex-wrap gap-2">{(Object.keys(PAYOUT) as Payout[]).map((m) => <Chip key={m} label={PAYOUT[m]} selected={method === m} disabled={busy} onPress={() => setMethod(m)} />)}</HStack>
            <LabeledInput label={t('Account name')} value={accountName} onChangeText={setAccountName} maxLength={80} editable={!busy} />
            <LabeledInput label={t(method === 'bank' ? 'Bank and account number' : 'Mobile number')} value={accountNumber} onChangeText={setAccountNumber} maxLength={40} editable={!busy} />
            <LabeledInput label={t('Reason')} placeholder={t('For example, leaving Bolinao')} value={reason} onChangeText={setReason} maxLength={500} editable={!busy} />
            <ErrorText>{error}</ErrorText>
            <Button title="Send request" loading={busy} disabled={!amount || !accountName.trim() || !accountNumber.trim() || reason.trim().length < 3 || hasOpen} onPress={() => void send()} />
            <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
          </Card>
        ) : null}

        {walletRefunds?.length ? (
          <VStack className="gap-2">
            <Label>Refunds to GCash or Maya</Label>
            {walletRefunds.map((r) => (
              <Card key={r._id} className="gap-1">
                <HStack className="flex-wrap items-center justify-between gap-2"><Text weight="bold">{pesoExact(r.amount)} to {PAYOUT[r.method]}</Text><Badge label={r.status === 'sent' ? 'Sent' : 'Being sent'} tone={r.status === 'sent' ? 'success' : 'primary'} /></HStack>
                <Text className="text-xs text-muted">{r.reason}{r.reference ? ` · reference ${r.reference}` : ''}</Text>
              </Card>
            ))}
          </VStack>
        ) : null}

        {w.requests.length ? (
          <VStack className="gap-2">
            <Label>Cash-out requests</Label>
            {w.requests.map((r) => {
              const s = REQUEST_STATUS[r.status] ?? REQUEST_STATUS.requested!;
              return (
                <Card key={r._id} className="gap-1">
                  <HStack className="flex-wrap items-center justify-between gap-2"><Text weight="bold">{pesoExact(r.amount)} to {PAYOUT[r.method]}</Text><Badge label={s.label} tone={s.tone} /></HStack>
                  <Text className="text-xs text-muted">{shortDateTime(r.at)}{r.paymentRef ? ` · ref ${r.paymentRef}` : ''}</Text>
                  {r.note ? <Text className="text-sm">{r.note}</Text> : null}
                </Card>
              );
            })}
          </VStack>
        ) : null}

        <VStack className="gap-2">
          <Text weight="bold" className="text-lg">{t('Credit history')}</Text>
          <Card className="gap-0 p-4">
            {history.status === 'LoadingFirstPage' ? <Loading /> : null}
            {history.status !== 'LoadingFirstPage' && history.results.length === 0 ? <Text className="text-sm text-muted">{t('No credit activity yet.')}</Text> : null}
            {history.results.map((entry, index) => (
              <Box key={entry._id}>
                {index > 0 ? <Divider /> : null}
                <HStack className="items-center gap-3 py-3">
                  <Box className="h-9 w-9 items-center justify-center rounded-xl bg-cream">
                    <Icon as={entry.amount < 0 ? ArrowUpRight : ArrowDownLeft} size="sm" className={entry.amount < 0 ? 'text-muted' : 'text-success'} />
                  </Box>
                  <VStack className="min-w-0 flex-1 gap-1">
                    <Text className="text-sm">{entry.label}</Text>
                    <Text className="text-xs text-muted">{shortDateTime(entry.at)}</Text>
                  </VStack>
                  <Text weight="bold" className={entry.amount < 0 ? 'text-ink' : 'text-success'}>{entry.amount < 0 ? '−' : '+'}{pesoExact(Math.abs(entry.amount))}</Text>
                </HStack>
              </Box>
            ))}
            {history.status === 'CanLoadMore' || history.status === 'LoadingMore' ? (
              <Button title="Show older" variant="ghost" loading={history.status === 'LoadingMore'} onPress={() => history.loadMore(20)} />
            ) : null}
          </Card>
        </VStack>
      </VStack>
    </Screen>
  );
}
