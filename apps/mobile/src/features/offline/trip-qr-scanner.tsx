import { tripCodeFromQr } from '@kadao/core';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Linking, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Icon, Text } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';

/**
 * Full-screen camera that reads the passenger's trip QR and hands back the trip code. Scanning works without signal:
 * the caller checks the code like a typed one, and the server checks it again.
 */
export function TripQrScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [notTrip, setNotTrip] = useState(false);
  const done = useRef(false);

  function scanned(data: string) {
    if (done.current) return;
    const code = tripCodeFromQr(data);
    if (!code) return setNotTrip(true);
    done.current = true;
    onCode(code);
  }

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} onShow={() => { done.current = false; setNotTrip(false); }}>
      <Box className="flex-1 bg-black">
        {permission?.granted ? (
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={open ? ({ data }) => scanned(data) : undefined} />
        ) : (
          <Box className="flex-1 items-center justify-center gap-4 px-8">
            <Text weight="bold" className="text-center text-lg text-white">{t('Allow the camera to scan the trip QR')}</Text>
            <Text className="text-center text-sm text-white/80">{t('Kadao uses the camera only while this screen is open.')}</Text>
            {permission && !permission.canAskAgain
              ? <Button title={t('Open settings')} onPress={() => void Linking.openSettings()} />
              : <Button title={t('Allow camera')} onPress={() => void requestPermission()} />}
          </Box>
        )}

        {permission?.granted ? (
          <Box pointerEvents="none" className="absolute inset-0 items-center justify-center">
            <Box className="h-64 w-64 rounded-3xl border-4 border-white/90" />
            <Box className="mt-6 rounded-full bg-black/60 px-4 py-2">
              <Text weight="bold" className="text-center text-sm text-white">
                {notTrip ? t('That is not a Kadao trip QR.') : t("Point at the passenger's trip QR")}
              </Text>
            </Box>
          </Box>
        ) : null}

        <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={onClose}
          style={{ position: 'absolute', top: insets.top + 12, right: 16 }}
          className="h-11 w-11 items-center justify-center rounded-full bg-black/60">
          <Icon as={X} size="md" className="text-white" />
        </Pressable>
      </Box>
    </Modal>
  );
}
