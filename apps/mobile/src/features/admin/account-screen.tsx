import { Globe } from 'lucide-react-native';

import { MenuRow } from '@/components/ui';
import { AccountPage, MenuGroup } from '@/features/account/account-page';
import { useSession } from '@/lib/auth';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';
import { openWebPage } from '@/lib/web';

export function AdminAccountScreen() {
  const profile = useProfile();
  const { signOut } = useSession();

  return (
    <AccountPage name={profile?.name ?? ''} detail={profile?.activeRole === 'super_admin' ? 'Super Admin' : 'Admin'}
      onSignOut={async () => { await forgetThisPhone(); await signOut(); }}>
      <MenuGroup title="Admin tools">
        <MenuRow Icon={Globe} tone="primary" label="Open the web console" onPress={() => void openWebPage('/admin')} />
      </MenuGroup>
    </AccountPage>
  );
}
