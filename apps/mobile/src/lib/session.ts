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

/** True on the demo deployment, where GCash, Maya and card payments are simulated (no real money moves). */
export function useDemoPayments() {
  const { tenantSlug } = useTenant();
  return useQuery(api.catalog.launchStatus, { tenantSlug })?.demoPaymentsAvailable === true;
}
