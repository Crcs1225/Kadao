import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { useEffect, useState } from 'react';

import { keep, readKept } from '@/lib/kept';
import { useTenant } from '@/lib/session';

export type EmergencyNumber = { label: string; number: string; verified: boolean };

/** Before anything was ever loaded. */
const ONLY_911: EmergencyNumber[] = [{ label: 'National emergency', number: '911', verified: true }];

/** Keeps the town's numbers on the phone while there is signal: an SOS often happens where there is none. */
export function EmergencyNumbersKeeper() {
  const { tenantSlug } = useTenant();
  const live = useQuery(api.catalog.emergencyNumbers, { tenantSlug });
  useEffect(() => {
    if (live) void keep('numbers', live).catch(() => undefined);
  }, [live]);
  return null;
}

/** The numbers on this phone, for pages without server data. */
export function useKeptNumbers(): EmergencyNumber[] {
  const [kept, setKept] = useState<EmergencyNumber[] | null>(null);
  useEffect(() => { void readKept<EmergencyNumber[]>('numbers').then(setKept); }, []);
  // An older app may have kept numbers nobody checked.
  const checked = kept?.filter((n) => n.verified);
  return checked?.length ? checked : ONLY_911;
}

export function useEmergencyNumbers(): EmergencyNumber[] {
  const { tenantSlug } = useTenant();
  const kept = useKeptNumbers();
  return useQuery(api.catalog.emergencyNumbers, { tenantSlug }) ?? kept;
}
