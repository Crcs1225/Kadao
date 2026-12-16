import { MapPin } from 'lucide-react-native';

import { Badge, Icon } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** Estimated road distance from the town center. Nothing for a place without a map pin. */
export function TownDistance({ km }: { km: number | null | undefined }) {
  const t = useT();
  if (km == null) return null;
  return <Badge label={km === 0 ? t('In town') : t('About {km} km from town', { km })} tone="neutral" icon={<Icon as={MapPin} size="2xs" className="text-muted" />} />;
}
