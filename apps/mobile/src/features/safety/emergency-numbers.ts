import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';

import { useTenant } from '@/lib/session';

export type EmergencyNumber = { label: string; number: string; verified: boolean };

const KEY = 'kadao.emergencyNumbers.v1';
/** Before anything was ever loaded. */
const ONLY_911: EmergencyNumber[] = [{ label: 'National emergency', number: '911', verified: true }];

export function parseNumbers(saved: string | null): EmergencyNumber[] | null {
  try {
    const rows: unknown = JSON.parse(saved ?? 'null');
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const ok = rows.every((r: Partial<EmergencyNumber> | null) => typeof r?.label === 'string' && typeof r.number === 'string' && typeof r.verified === 'boolean');
    return ok ? (rows as EmergencyNumber[]) : null;
  } catch {
    return null;
  }
}

/** Keeps the town's numbers on the phone while there is signal: an SOS often happens where there is none. */
export function EmergencyNumbersKeeper() {
  const { tenantSlug } = useTenant();
  const live = useQuery(api.catalog.emergencyNumbers, { tenantSlug });
  useEffect(() => {
    if (live) void (async () => { await SecureStore.setItemAsync(KEY, JSON.stringify(live)); })().catch(() => undefined);
  }, [live]);
  return null;
}

export function useEmergencyNumbers(): EmergencyNumber[] {
  const { tenantSlug } = useTenant();
  const live = useQuery(api.catalog.emergencyNumbers, { tenantSlug });
  const [kept, setKept] = useState<EmergencyNumber[] | null>(null);
  useEffect(() => {
    void (async () => setKept(parseNumbers(await SecureStore.getItemAsync(KEY))))().catch(() => undefined);
  }, []);
  return live ?? kept ?? ONLY_911;
}
