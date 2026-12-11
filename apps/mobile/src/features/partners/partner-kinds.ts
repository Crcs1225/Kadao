import type { PartnerKind } from '@kadao/core';
import { CarFront, Hotel, UserCheck, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';

import type { Tone } from '@/components/ui';

/** Icon and color of each kind, the same as its service on Home. */
export const KIND_LOOK: Record<PartnerKind, { Icon: LucideIcon; tone: Tone }> = {
  driver: { Icon: CarFront, tone: 'primary' },
  guide: { Icon: UserCheck, tone: 'accent' },
  resort: { Icon: Hotel, tone: 'pink' },
  restaurant: { Icon: UtensilsCrossed, tone: 'warning' },
};
