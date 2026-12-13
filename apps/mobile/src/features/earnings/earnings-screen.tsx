import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, Card, Chip, ErrorText, Input, Label, Loading, Screen, TabHeader, Text } from '@/components/ui';
import { errorMessage, pesoExact, shortDateTime } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { manilaToday } from '@/lib/time';

type Method = 'gcash' | 'maya' | 'bank';
const ACCOUNT_LABEL: Record<Method, string> = { gcash: 'GCash', maya: 'Maya', bank: 'Bank account' };
const STATE = { due: { label: 'Due this payday', tone: 'success' }, next_week: { label: 'Next payday', tone: 'neutral' }, paid: { label: 'Paid', tone: 'primary' } } as const;
const KIND = { trip: 'Trip from {place}', no_show: 'No-show at {place}', late_cancel: 'Late cancellation from {place}' } as const;
const dayLabel = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric' });

/** P1-16: the driver's weekly pay, each trip, the payments made and where Kadao sends the money. */
export function EarningsScreen() {
  const data = useQuery(api.driverSettlements.mine, { onDate: manilaToday() });
  const t = useT();
  return (
    <Screen header={<TabHeader title={t('Earnings')} />}>
      <Box className="gap-4 px-6 pb-10">
        {data === undefined ? <Loading /> : data === null ? (
          <Card><Text className="text-muted">{t('No driver profile on this account.')}</Text></Card>
        ) : (
          <>
            <Card className="gap-3">
              <Label>{t('Due this payday')}</Label>
              <Text weight="extrabold" className="text-3xl">{pesoExact(data.due)}</Text>
              <Text className="text-sm text-muted">
                {data.dueTrips === 1 ? t('1 trip from past weeks.') : t('{n} trips from past weeks.', { n: data.dueTrips })} {t('Kadao pays every Monday for the week before (Monday to Sunday).')}
              </Text>
              <Box className="flex-row gap-3">
                <Box className="flex-1 rounded-2xl bg-cream p-3">
                  <Text className="text-xs text-muted">{t('Next payday')}{data.nextPayday ? ` · ${dayLabel.format(data.nextPayday)}` : ''}</Text>
                  <Text weight="bold" className="text-lg">{pesoExact(data.upcoming)}</Text>
                </Box>
                <Box className="flex-1 rounded-2xl bg-cream p-3">
                  <Text className="text-xs text-muted">{t('Paid so far')}</Text>
                  <Text weight="bold" className="text-lg">{pesoExact(data.settled)}</Text>
                </Box>
              </Box>
            </Card>

            <PayoutAccountCard account={data.account} holdUntil={data.accountOnHoldUntil} />

            <Card className="gap-2">
              <Label>{t('Trips')}</Label>
              {data.lines.length === 0 ? <Text className="text-sm text-muted">{t('No paid trips yet. Go online to get offers.')}</Text> : data.lines.map((l) => (
                <Box key={l.bookingId} className="flex-row items-center justify-between gap-3 border-b border-line py-2">
                  <Box className="flex-1 gap-1">
                    <Text weight="semibold" className="text-sm">{t(KIND[l.kind], { place: l.pickup })}</Text>
                    <Text className="text-xs text-muted">{shortDateTime(l.at)}</Text>
                    <Box className="flex-row"><Badge label={t(STATE[l.state].label)} tone={STATE[l.state].tone} /></Box>
                  </Box>
                  <Text weight="bold">{pesoExact(l.amount)}</Text>
                </Box>
              ))}
            </Card>

            {data.history.length ? (
              <Card className="gap-2">
                <Label>{t('Payments')}</Label>
                {data.history.map((h) => (
                  <Box key={h.at} className="gap-1 border-b border-line py-2">
                    <Text weight="semibold">{pesoExact(h.amount)} · {h.trips === 1 ? t('1 trip') : t('{n} trips', { n: h.trips })}</Text>
                    <Text className="text-xs text-muted">{shortDateTime(h.at)} · {h.method} · {t('ref')} {h.reference}</Text>
                  </Box>
                ))}
              </Card>
            ) : null}
          </>
        )}
      </Box>
    </Screen>
  );
}

function PayoutAccountCard({ account, holdUntil }: { account: { method: Method; accountName: string; accountNumber: string } | null; holdUntil: number | null }) {
  const save = useMutation(api.driverSettlements.setMyPayoutAccount);
  const money = useMoneyConfirmation();
  const [editing, setEditing] = useState(account === null);
  const [method, setMethod] = useState<Method>(account?.method ?? 'gcash');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT();

  async function submit() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await save({ method, accountName: name, accountNumber: number });
      setEditing(false);
      setName('');
      setNumber('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="gap-3">
      <Label>{t('Where Kadao sends your pay')}</Label>
      {account && !editing ? (
        <>
          <Text weight="semibold">{t(ACCOUNT_LABEL[account.method])} {account.accountNumber}</Text>
          <Text className="text-sm text-muted">{account.accountName}</Text>
          <Button title={t('Change account')} variant="outline" onPress={() => setEditing(true)} />
        </>
      ) : (
        <>
          <Box className="flex-row flex-wrap gap-2">
            {(['gcash', 'maya', 'bank'] as const).map((m) => <Chip key={m} label={t(ACCOUNT_LABEL[m])} selected={method === m} onPress={() => setMethod(m)} />)}
          </Box>
          <Input placeholder={t('Account name')} value={name} onChangeText={setName} autoComplete="name" maxLength={80} />
          <Input placeholder={method === 'bank' ? t('Account number') : t('Mobile number')} value={number} onChangeText={setNumber} keyboardType="phone-pad" maxLength={40} />
          {account ? <Text className="text-xs text-muted">{t('For your safety, pay to a new account waits 48 hours after a change, and Kadao is told.')}</Text> : null}
          <Button title={t('Save account')} loading={pending} disabled={name.trim().length < 2 || number.trim().length < 4} onPress={() => money.confirm({
            title: t('Confirm payout account'),
            message: t('Kadao will send future payouts to {name} ({account}) via {method}.', {
              name: name.trim(), account: number.trim(), method: t(ACCOUNT_LABEL[method]),
            }),
            confirmLabel: t('Save account'),
          }, () => { void submit(); })} />
          {account ? <Button title={t('Cancel')} variant="ghost" onPress={() => setEditing(false)} /> : null}
        </>
      )}
      {holdUntil ? <Text className="text-xs text-warning">{t('Your account was changed: pay to it waits until {when}.', { when: shortDateTime(holdUntil) })}</Text> : null}
      {!account ? <Text className="text-xs text-muted">{t('Until you add an account, Kadao pays you in cash.')}</Text> : null}
      <ErrorText>{error}</ErrorText>
      {money.dialog}
    </Card>
  );
}
