import { MessageSquare, Phone } from 'lucide-react-native';
import { Linking } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Button, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { colors } from '@kadao/ui';

/**
 * Call or text the other side of a ride (decided 2026-12-08: real numbers, shown only while the ride
 * is on). Opens the phone's own dialer or messages app, so it works on load-only plans too.
 */
export function ContactButtons({ phone, who }: { phone: string | null; who: string }) {
  const t = useT();
  if (!phone) return <Text className="text-sm text-muted">{t('{name} has no mobile number on file.', { name: who })}</Text>;
  const tel = phone.replace(/[^\d+]/g, '');
  return (
    <Box className="flex-row gap-2">
      <Button className="flex-1" title={t('Call')} variant="outline" accessibilityLabel={`Call ${who}`} icon={<Phone size={16} color={colors.ink} />} onPress={() => void Linking.openURL(`tel:${tel}`)} />
      <Button className="flex-1" title={t('Text')} variant="outline" accessibilityLabel={`Text ${who}`} icon={<MessageSquare size={16} color={colors.ink} />} onPress={() => void Linking.openURL(`sms:${tel}`)} />
    </Box>
  );
}
