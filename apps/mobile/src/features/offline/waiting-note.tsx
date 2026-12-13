import { colors } from '@kadao/ui';
import { CloudUpload } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Text } from '@/components/ui';
import { useT } from '@/lib/i18n';

import { useWaiting } from './outbox';

/** "Saved on this phone": shown while something the person did still has to reach Kadao. */
export function WaitingNote({ owner }: { owner: string }) {
  const t = useT();
  const trips = useWaiting().filter((e) => e.owner === owner && e.kind !== 'sos');
  if (!trips.length) return null;
  const ended = trips.some((e) => e.kind === 'end');
  return (
    <Box accessibilityRole="alert" className="flex-row items-center gap-3 rounded-2xl bg-warning-soft p-4">
      <CloudUpload size={20} color={colors.warning} />
      <Box className="flex-1">
        <Text weight="bold">{ended ? t('Trip ended. Saved on this phone.') : t('Trip started. Saved on this phone.')}</Text>
        <Text className="text-sm text-muted">{t('Kadao gets it by itself when there is signal. Do not sign out until then.')}</Text>
      </Box>
    </Box>
  );
}
