import { useMoneyConfirmation } from '@/components/money-confirmation';
import { describeError, tripCodeCheck } from '@kadao/core';
import { colors } from '@kadao/ui';
import { Hash, ScanLine } from 'lucide-react-native';
import { useState } from 'react';

import { Button, ErrorText, Icon, Input, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

import { submit } from './outbox';
import type { Action } from './queue';
import { TripQrScanner } from './trip-qr-scanner';

/** Start a trip with the passenger's code, or end it. Works the same with and without signal. */
export function TripSteps({ owner, trip }: { owner: string; trip: { bookingId: string; status: string; codeCheck: number | null; cashDue: number } }) {
  const t = useT();
  const money = useMoneyConfirmation();
  const [tripCode, setTripCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  async function send(action: Action) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const answer = await submit(owner, action);
    if (answer && !answer.ok) setError(describeError(answer.error));
    else setTripCode('');
    setBusy(false);
  }

  if (trip.status !== 'accepted') {
    return (
      <>
        <ErrorText>{error}</ErrorText>
        <Button title={trip.cashDue > 0 ? t('End trip · {amount} received', { amount: pesoExact(trip.cashDue) }) : t('End trip')} loading={busy}
          onPress={() => {
            const end = () => { void send({ kind: 'end', bookingId: trip.bookingId, cashShown: trip.cashDue }); };
            money.confirm({
              title: t(trip.cashDue > 0 ? 'Confirm cash received' : 'End this trip?'),
              message: trip.cashDue > 0 ? t('Confirm you received {amount} in cash from your passenger before ending the trip.', { amount: pesoExact(trip.cashDue) })
                : t('This ride is paid online. Kadao includes your share in your payout.'),
              confirmLabel: t('End trip'),
            }, end);
          }} />
        {money.dialog}
      </>
    );
  }
  function start(code: string) {
    // The phone catches a mistyped code itself; the server still checks the whole code.
    if (trip.codeCheck !== null && tripCodeCheck(trip.bookingId, code) !== trip.codeCheck) return setError(describeError('wrong_trip_code'));
    void send({ kind: 'start', bookingId: trip.bookingId, tripCode: code });
  }

  return (
    <>
      <Button title={t('Scan trip QR')} loading={busy} icon={<Icon as={ScanLine} size="sm" className="text-white" />} onPress={() => { setError(null); setScanning(true); }} />
      <TripQrScanner open={scanning} onClose={() => setScanning(false)}
        onCode={(code) => { setScanning(false); setTripCode(code); start(code); }} />
      <Text className="text-center text-xs text-muted">{t('Or type the trip code')}</Text>
      <Input icon={<Hash size={18} color={colors.faint} />} placeholder={t("Tourist's trip code (e.g. BLN-7K2Q)")} autoCapitalize="characters" autoCorrect={false} value={tripCode} onChangeText={setTripCode} />
      <ErrorText>{error}</ErrorText>
      <Button title={t('Start trip')} variant="outline" loading={busy} disabled={tripCode.trim().length < 4} onPress={() => start(tripCode)} />
    </>
  );
}
