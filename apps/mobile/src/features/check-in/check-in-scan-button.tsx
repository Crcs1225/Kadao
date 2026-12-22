import { api } from '@kadao/backend/api';
import { checkInFromQr } from '@kadao/core';
import { useMutation } from 'convex/react';
import { ScanLine } from 'lucide-react-native';
import { useState } from 'react';

import { QrScannerModal } from '@/components/qr-scanner';
import { Button, Icon, useNotify } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';

/**
 * The partner's check-in scanner (resorts, restaurants, guides): reads the tourist's check-in QR, and each scan moves
 * the booking to its next step (arrival, then the end). Only scans count as proof; there is no typed code.
 */
export function CheckInScanButton({ label }: { label?: string }) {
  const t = useT();
  const notify = useNotify();
  const scan = useMutation(api.checkIns.scan);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const step = {
    checked_in: { stay: t('Checked in'), food: t('Customer arrived'), tour: t('Tour started') },
    completed: { stay: t('Checked out'), food: t('Order served'), tour: t('Tour completed') },
  };

  function scanned(text: string) {
    setOpen(false);
    setBusy(true);
    scan({ text })
      .then((r) => r.step === 'waiting'
        ? notify.info(t('{guest}: nothing to do yet', { guest: r.guest }), r.detail)
        : notify.success(`${step[r.step][r.kind]}: ${r.guest}`, r.detail))
      .catch((e: unknown) => notify.error(t('Not checked in'), errorMessage(e)))
      .finally(() => setBusy(false));
  }

  return (
    <>
      <Button title={label ?? t('Scan check-in QR')} loading={busy} icon={<Icon as={ScanLine} size="sm" className="text-white" />} onPress={() => setOpen(true)} />
      <QrScannerModal open={open} onClose={() => setOpen(false)} read={(text) => (checkInFromQr(text) ? text : null)} onRead={scanned}
        cameraLabel={t("Allow the camera to scan the guest's check-in QR")} pointLabel={t("Point at the guest's check-in QR")} wrongLabel={t('That is not a Kadao check-in QR.')} />
    </>
  );
}
