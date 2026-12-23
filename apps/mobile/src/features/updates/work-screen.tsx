import { Globe, LogOut, UserRoundPen } from 'lucide-react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { ErrorText, MenuGroup, MenuRow, Text } from '@/components/ui';
import { RoleSwitch } from '@/features/account/role-switch';
import { useSession } from '@/lib/auth';
import { errorMessage } from '@/lib/format';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';
import { openWebPage } from '@/lib/web';
import { colors } from '@kadao/ui';

import { UpdatesScreen } from './updates-screen';

/** Resort and restaurant owners and staff work on the website; here they get their news (orders, payments, SOS). */
export function WorkScreen() {
  const { signOut } = useSession();
  const roles = useProfile()?.roles ?? [];
  // RoleSwitch already has a row for each business.
  const isOwner = roles.includes('resort') || roles.includes('restaurant');
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setLeaving(true);
    setError(null);
    try {
      await forgetThisPhone();
      await signOut();
      router.replace('/sign-in');
    } catch (e) {
      setError(errorMessage(e));
      setLeaving(false);
    }
  }

  return (
    <UpdatesScreen role="work" top={
      <Box className="gap-3 px-6 pb-4">
        <Text className="px-1 text-sm text-muted">Your news shows here. Answer orders and bookings on the Kadao website; it works in this phone&apos;s browser too.</Text>
        <RoleSwitch />
        <MenuGroup>
        {isOwner ? null : <MenuRow Icon={Globe} tone="primary" label="Open my work page" onPress={() => void openWebPage('/console')} />}
        <MenuRow Icon={UserRoundPen} tone="accent" label="My details and email for news" onPress={() => router.push('/my-details')} />
        {leaving ? <ActivityIndicator color={colors.danger} /> : <MenuRow Icon={LogOut} tone="danger" label="Log out" onPress={() => void leave()} />}
        </MenuGroup>
        <ErrorText>{error}</ErrorText>
      </Box>
    } />
  );
}
