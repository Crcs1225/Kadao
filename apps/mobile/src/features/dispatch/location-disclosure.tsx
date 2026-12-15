import { colors } from '@kadao/ui';
import { MapPinned } from 'lucide-react-native';
import { Modal } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { Box } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';
import { openWebPage } from '@/lib/web';

/**
 * Shown before the phone asks for location "all the time". Google Play requires it: it must say that location is
 * collected, for what, and that this goes on while the app is closed or not in use. Keep those words when editing.
 */
export function LocationDisclosure({ open, onContinue, onClose }: { open: boolean; onContinue: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <Screen className="gap-5 px-6 pt-10" footer={
        <Box className="gap-2">
          <Button title={t('Continue')} onPress={onContinue} />
          <Button title={t('Not now')} variant="ghost" onPress={onClose} />
        </Box>
      }>
        <Box className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft"><MapPinned size={30} color={colors.primary} /></Box>
        <Text weight="extrabold" accessibilityRole="header" className="text-2xl">{t('Share your location during rides')}</Text>
        <Text className="text-base">{t('Kadao collects location data to show your passenger where you are during a ride, even when the app is closed or not in use.')}</Text>
        <Text className="text-sm text-muted">• {t('It starts when you have a ride to serve and stops when the ride ends.')}</Text>
        <Text className="text-sm text-muted">• {t('Your passenger and Kadao use it for that ride only. It is never used for ads.')}</Text>
        <Text className="text-sm text-muted">• {t('A notice stays on your phone while it is being shared.')}</Text>
        <Text className="text-sm">{t('On the next screen, choose “Allow all the time”.')}</Text>
        <Text accessibilityRole="link" weight="semibold" className="text-sm text-primary" onPress={() => void openWebPage('/privacy')}>{t('Privacy policy')}</Text>
      </Screen>
    </Modal>
  );
}
