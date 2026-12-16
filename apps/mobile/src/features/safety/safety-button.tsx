import { router } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';

import { Icon } from '@/components/ui';
import { Pressable } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';

/** Opens SOS. Every tourist tab and the live map show it, so help is always one tap away; red is kept for it. */
export function SafetyButton() {
  const t = useT();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('SOS')} hitSlop={6} onPress={() => router.push('/tourist/sos')}
      className="h-12 w-12 shrink-0 items-center justify-center rounded-full bg-danger shadow-soft data-[active=true]:scale-95">
      <Icon as={ShieldAlert} size="xl" className="text-white" />
    </Pressable>
  );
}
