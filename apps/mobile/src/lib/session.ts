import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';

import { manilaToday } from './time';

export { manilaToday };

/** Signed-in profile (undefined while loading, null when signed out). */
export function useProfile() {
  return useQuery(api.me.profile, {});
}

export function useTenant() {
  const profile = useProfile();
  return { tenantSlug: profile?.tenantSlug ?? 'bolinao', onDate: manilaToday(), profile };
}
