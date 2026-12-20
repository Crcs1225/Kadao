import { tripFromQr } from '@kadao/core';

import { QrScannerModal } from '@/components/qr-scanner';
import { useT } from '@/lib/i18n';

/**
 * Full-screen camera that reads the passenger's trip QR and hands back the trip code and its hidden secret. Scanning
 * works without signal: the phone checks the code, and the server checks both again.
 */
export function TripQrScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (scan: { code: string; secret: string | null }) => void }) {
  const t = useT();
  return (
    <QrScannerModal open={open} onClose={onClose} read={tripFromQr} onRead={onCode}
      cameraLabel={t('Allow the camera to scan the trip QR')} pointLabel={t("Point at the passenger's trip QR")} wrongLabel={t('That is not a Kadao trip QR.')} />
  );
}
