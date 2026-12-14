import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Award, BedDouble, Compass, UtensilsCrossed } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Card, SectionHeader, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';

const ICON = { resort: BedDouble, restaurant: UtensilsCrossed, guide: Compass } as const;
const LABEL = { resort: 'Stay', restaurant: 'Restaurant', guide: 'Guide' } as const;

/** "Recommended by Kadao" (G-08): Kadao Trusted places and guides. Nothing until there are some. */
export function RecommendedByKadao() {
  const t = useT();
  const { tenantSlug } = useTenant();
  const items = useQuery(api.trust.recommended, { tenantSlug });
  if (!items?.length) return null;
  const open = (item: (typeof items)[number]) => {
    if (item.kind === 'resort') router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: item.id } });
    else if (item.kind === 'restaurant') router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: item.id } });
    else router.push({ pathname: '/tourist/guides/[guideId]', params: { guideId: item.id } });
  };
  return (
    <Box className="mt-8">
      <SectionHeader title={t('Recommended by Kadao')} />
      <Box className="gap-3 px-6">
        {items.map((item) => {
          const Icon = ICON[item.kind];
          return (
            <Card key={`${item.kind}-${item.id}`} onPress={() => open(item)} className="flex-row items-center gap-3 p-4">
              <Box className="h-11 w-11 items-center justify-center rounded-2xl" style={{ backgroundColor: `${colors.star}40` }}><Icon size={20} color={colors.ink} /></Box>
              <Box className="flex-1">
                <Text weight="bold" numberOfLines={1}>{item.name}</Text>
                <Text className="text-xs text-muted" numberOfLines={1}>{t(LABEL[item.kind])} · {item.detail === 'Local guide' ? t('Local guide') : item.detail}</Text>
              </Box>
              <Award size={18} color="#D97706" />
            </Card>
          );
        })}
      </Box>
    </Box>
  );
}
