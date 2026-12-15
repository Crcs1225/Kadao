import { router } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';

import { RoundButton } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** Opens SOS. Every tourist tab and the live map show it, so help is always one tap away. */
export function SafetyButton() {
  const t = useT();
  return <RoundButton Icon={ShieldAlert} label={t('Safety')} onPress={() => router.push('/tourist/sos')} />;
}
