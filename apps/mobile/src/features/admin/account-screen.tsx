import { router } from 'expo-router';
import { Bell } from 'lucide-react-native';

import { MenuRow } from '@/components/ui';
import { AccountPage, MenuGroup } from '@/features/account/account-page';
import { useSession } from '@/lib/auth';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';
import { AdminWebButton } from './admin-page';

export function AdminAccountScreen() {
  const profile = useProfile();
  const { signOut } = useSession();

  return (
    <AccountPage name={profile?.name ?? ''} detail={profile?.activeRole === 'super_admin' ? 'Super Admin' : 'Admin'}
      onSignOut={async () => { await forgetThisPhone(); await signOut(); }}>
      <MenuGroup title="Admin tools">
        <MenuRow Icon={Bell} tone="primary" label="Staff notifications" onPress={() => router.push('/admin/notifications')} />
        <AdminWebButton path="/admin" title="Open the web console" />
      </MenuGroup>
    </AccountPage>
  );
}
