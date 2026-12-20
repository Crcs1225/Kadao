import { CameraView, useCameraPermissions } from 'expo-camera';
import { X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Linking, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Icon, Text } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';

/**
 * Full-screen camera that reads QR codes until `read` accepts one (it returns null for a QR of another kind, then
 * `wrongLabel` shows and scanning goes on). The camera runs only while the modal is open.
 */
export function QrScannerModal<T>({ open, onClose, read, onRead, cameraLabel, pointLabel, wrongLabel }: {
  open: boolean;
  onClose: () => void;
  read: (text: string) => T | null;
  onRead: (value: T) => void;
  /** Asked before the camera permission, e.g. "Allow the camera to scan the trip QR". */
  cameraLabel: string;
  pointLabel: string;
  wrongLabel: string;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [wrong, setWrong] = useState(false);
  const done = useRef(false);

  function scanned(data: string) {
    if (done.current) return;
    const value = read(data);
    if (value === null) return setWrong(true);
    done.current = true;
    onRead(value);
  }

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} onShow={() => { done.current = false; setWrong(false); }}>
      <Box className="flex-1 bg-black">
        {permission?.granted ? (
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={open ? ({ data }) => scanned(data) : undefined} />
        ) : (
          <Box className="flex-1 items-center justify-center gap-4 px-8">
            <Text weight="bold" className="text-center text-lg text-white">{cameraLabel}</Text>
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
              <Text weight="bold" className="text-center text-sm text-white">{wrong ? wrongLabel : pointLabel}</Text>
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
