import { useMoneyConfirmation } from '@/components/money-confirmation';
import { describeError, tripCodeCheck } from '@kadao/core';
import { ScanLine } from 'lucide-react-native';
import { useState } from 'react';

import { Button, ErrorText, Icon, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

import { submit } from './outbox';
import type { Action } from './queue';
import { TripQrScanner } from './trip-qr-scanner';

/** Start and end a trip by scanning the passenger's QR (decided 2026-12-21). Works the same with and without signal. */
export function TripSteps({ owner, trip }: { owner: string; trip: { bookingId: string; status: string; codeCheck: number | null; cashDue: number; startedByAdmin?: boolean } }) {
  const t = useT();
  const money = useMoneyConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  async function send(action: Action) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const answer = await submit(owner, action);
    if (answer && !answer.ok) setError(describeError(answer.error));
    setBusy(false);
  }

  if (trip.status !== 'accepted') {
    // Drop-off (decided 2026-12-21): scan the passenger's QR to end; if they already left, end it anyway and Kadao is told.
    const end = (drop: { secret?: string; passengerLeft?: boolean }) => {
      money.confirm({
        title: t(trip.cashDue > 0 ? 'Confirm cash received' : 'End this trip?'),
        message: trip.cashDue > 0 ? t('Confirm you received {amount} in cash from your passenger before ending the trip.', { amount: pesoExact(trip.cashDue) })
          : t('This ride is paid online. Kadao includes your share in your payout.'),
        confirmLabel: t('End trip'),
      }, () => { void send({ kind: 'end', bookingId: trip.bookingId, cashShown: trip.cashDue, ...drop }); });
    };
    return (
      <>
        <ErrorText>{error}</ErrorText>
        {trip.cashDue > 0 ? <Text weight="bold">{t('Collect {amount} in cash', { amount: pesoExact(trip.cashDue) })}</Text> : null}
        <Button title={t('Scan QR to end')} loading={busy}
          icon={<Icon as={ScanLine} size="sm" className="text-white" />} onPress={() => { setError(null); setScanning(true); }} />
        <TripQrScanner open={scanning} onClose={() => setScanning(false)}
          onCode={(scan) => { setScanning(false); end({ secret: scan.secret ?? undefined }); }} />
        <Button title={t('Passenger already left')} variant="outline" disabled={busy}
          onPress={() => money.confirm({
            title: t('Passenger already left?'),
            message: trip.startedByAdmin ? t("Kadao started this ride because the passenger's phone was off. End it when they get off. It does not count on your record.")
              : t('End the trip without the drop-off scan only if the passenger has gone. Kadao is told and it counts on your record.'),
            confirmLabel: t('End without scan'),
          }, () => { void send({ kind: 'end', bookingId: trip.bookingId, cashShown: trip.cashDue, passengerLeft: true }); })} />
        {money.dialog}
      </>
    );
  }
  function start(scan: { code: string; secret: string | null }) {
    // The phone catches a QR for another trip itself; the server still checks the code and the secret.
    if (trip.codeCheck !== null && tripCodeCheck(trip.bookingId, scan.code) !== trip.codeCheck) return setError(describeError('wrong_trip_code'));
    void send({ kind: 'start', bookingId: trip.bookingId, tripCode: scan.code, ...(scan.secret ? { secret: scan.secret } : {}) });
  }

  return (
    <>
      <Button title={t('Scan QR to start')} loading={busy} icon={<Icon as={ScanLine} size="sm" className="text-white" />} onPress={() => { setError(null); setScanning(true); }} />
      <TripQrScanner open={scanning} onClose={() => setScanning(false)}
        onCode={(scan) => { setScanning(false); start(scan); }} />
      <ErrorText>{error}</ErrorText>
    </>
  );
}
