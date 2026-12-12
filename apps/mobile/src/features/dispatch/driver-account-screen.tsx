import { api } from '@kadao/backend/api';
import { useMutation, useQuery } from 'convex/react';

import { InfoNote } from '@/components/ui';
import { RoleAccountScreen } from '@/features/roles/role-account-screen';
import { manilaToday } from '@/lib/time';

export function DriverAccountScreen() {
  const account = useQuery(api.dispatch.driverAccount, {});
  const home = useQuery(api.dispatch.driverHome, account?.status === 'approved' ? { onDate: manilaToday() } : 'skip');
  const checkOut = useMutation(api.dispatch.checkOut);

  const loading = account === undefined || (account?.status === 'approved' && home === undefined);
  const activeTrip = Boolean(home?.trip);

  return (
    <RoleAccountScreen
      onDuty={home?.checkedIn}
      signOutDisabled={loading || activeTrip}
      extra={activeTrip ? <InfoNote>Finish your current trip before signing out.</InfoNote> : undefined}
      beforeSignOut={async () => {
        if (home?.checkedIn) await checkOut({});
      }}
    />
  );
}
