import { readTerminalCheckInQr } from '@kadao/core';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';

export function TerminalQrScanner({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState('');
  const scanned = useRef(false);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Screen footer={<Button title="Close scanner" variant="outline" onPress={onClose} />}>
        <View className="gap-4 px-6 pt-8">
          <Text weight="extrabold" className="text-2xl text-ink">Scan terminal QR</Text>
          <Text className="text-sm text-muted">Point your camera at the Kadao terminal code.</Text>
          {permission?.granted ? (
            <View className="aspect-square overflow-hidden rounded-3xl bg-ink">
              <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onMountError={() => setError('The camera could not open. You can still enter the terminal code manually.')}
                onBarcodeScanned={({ data }) => {
                  if (scanned.current) return;
                  const code = readTerminalCheckInQr(data);
                  if (!code) {
                    setError('That QR code is not a Kadao terminal code.');
                    return;
                  }
                  scanned.current = true;
                  onCode(code);
                }} />
            </View>
          ) : permission && (
            permission.canAskAgain
              ? <Button title="Allow camera access" onPress={() => void requestPermission().catch(() => setError('Camera permission is unavailable.'))} />
              : <Text className="text-sm text-muted">Camera access is off. Enable it in your phone settings or enter the terminal code manually.</Text>
          )}
          {error ? <Text accessibilityRole="alert" className="text-sm text-danger">{error}</Text> : null}
        </View>
      </Screen>
    </Modal>
  );
}
