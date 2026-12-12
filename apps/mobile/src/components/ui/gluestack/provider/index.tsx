import { OverlayProvider } from '@gluestack-ui/core/overlay/creator';
import { ToastProvider } from '@gluestack-ui/core/toast/creator';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/** Hosts gluestack overlays (AlertDialog) and toasts. Mounted once in the root layout. Light theme only (Kadao palette). */
export function GluestackUIProvider({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1, width: '100%', height: '100%' }}>
      <OverlayProvider>
        <ToastProvider>{children}</ToastProvider>
      </OverlayProvider>
    </View>
  );
}
