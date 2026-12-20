import { api } from '@kadao/backend/api';
import { checkInQrText, type CheckInKind } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { CheckCircle2, QrCode } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { qrPath } from '@/components/trip-qr';
import { Button, Icon, Text } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { errorMessage, shortDateTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

/**
 * The tourist's check-in QR for a stay, food order or guided tour (decided 2026-12-20). The partner scans it when the
 * tourist arrives; the scan is the only proof the tourist came. The QR is made the first time it is opened.
 */
export function CheckInPassButton({ kind, bookingId }: { kind: CheckInKind; bookingId: string }) {
  const t = useT();
  const myPass = useMutation(api.checkIns.myPass);
  const [open, setOpen] = useState(false);
  const [pass, setPass] = useState<{ token: string; scannedAt: number | null; finishedAt: number | null } | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // Live while the QR is open, so each step ticks off the moment the partner scans.
  const live = useQuery(api.checkIns.passScans, open && pass ? { kind, bookingId } : 'skip');
  const scannedAt = live?.scannedAt ?? pass?.scannedAt ?? null;
  const finishedAt = live?.finishedAt ?? pass?.finishedAt ?? null;
  const who = { stay: t('the front desk'), food: t('the restaurant'), tour: t('your guide') }[kind];
  const steps = {
    stay: [t('Scanned at check-in'), t('Scanned at check-out')],
    food: [t('Scanned when you arrived'), t('Scanned when you got your order')],
    tour: [t('Scanned at the start'), t('Scanned at the end')],
  }[kind];

  function show() {
    setOpen(true);
    setError(null);
    myPass({ kind, bookingId }).then(setPass).catch((e: unknown) => setError(errorMessage(e)));
  }

  return (
    <>
      <Button title={t('Show check-in QR')} icon={<Icon as={QrCode} size="sm" className="text-white" />} onPress={show} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={() => setOpen(false)} className="flex-1 items-center justify-center bg-black/60 px-6">
          <Pressable onPress={() => undefined} className="w-full max-w-sm items-center gap-3 rounded-card bg-white p-6">
            <Text weight="extrabold" className="text-lg">{t('Your check-in QR')}</Text>
            <Text className="text-center text-sm text-muted">{t('Show this to {who} when you arrive and again at the end. Each scan confirms that step.', { who })}</Text>
            {error ? <Text className="text-center text-sm text-danger">{error}</Text>
              : pass === undefined ? <Text className="py-16 text-sm text-muted">{t('Making your QR…')}</Text>
              : pass === null ? <Text className="text-center text-sm">{t('The QR appears once this booking is confirmed and paid.')}</Text>
              : (
                <>
                  <CheckInQr text={checkInQrText(kind, pass.token)} />
                  <Box className="w-full gap-1.5">
                    {[{ label: steps[0]!, at: scannedAt }, { label: steps[1]!, at: finishedAt }].map((s) => (
                      <Box key={s.label} className="flex-row items-center gap-2">
                        <Icon as={CheckCircle2} size="sm" className={s.at !== null ? 'text-success' : 'text-faint'} />
                        <Text weight={s.at !== null ? 'semibold' : 'regular'} className={`flex-1 text-sm ${s.at !== null ? '' : 'text-muted'}`}>{s.label}</Text>
                        {s.at !== null ? <Text className="text-xs text-muted">{shortDateTime(s.at)}</Text> : null}
                      </Box>
                    ))}
                  </Box>
                  <Text className="text-center text-xs text-muted">{t('Turn your screen brightness up if the scan does not work.')}</Text>
                </>
              )}
            <Button title={t('Close')} variant="outline" onPress={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function CheckInQr({ text, size = 232 }: { text: string; size?: number }) {
  const qr = useMemo(() => qrPath(text), [text]);
  return (
    <Box className="rounded-card border border-line bg-white p-3">
      <Svg width={size} height={size} viewBox={`0 0 ${qr.size} ${qr.size}`} accessibilityLabel="Check-in QR">
        <Rect width={qr.size} height={qr.size} fill="#ffffff" />
        <Path d={qr.path} fill={colors.ink} />
      </Svg>
    </Box>
  );
}
