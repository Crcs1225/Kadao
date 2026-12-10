import { api } from '@kadao/backend/api';
import { useConvex, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Bell, Download, Heart, Trash2, UserRound, Wallet } from 'lucide-react-native';
import { Alert, Share, View } from 'react-native';

import { Card, IconTile, Label, MenuRow, Text } from '@/components/ui';
import { useSession } from '@/lib/auth';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';

import { AccountPage, MenuGroup } from './account-page';

/** The tourist's account: credit (from cancellations and promos only, no top-up), details, saved places. */
export function TouristAccountScreen() {
  const t = useT();
  const profile = useProfile();
  const credit = useQuery(api.bookings.creditBalance, {});
  const { signOut } = useSession();
  const convex = useConvex();

  async function shareMyData() {
    try {
      const data = await convex.query(api.me.exportData, {});
      await Share.share({ title: 'My Kadao data', message: JSON.stringify(data, null, 2) });
    } catch (e) {
      Alert.alert(t('Could not prepare your data'), errorMessage(e));
    }
  }

  return (
    <AccountPage name={profile?.name ?? ''} detail={profile ? (profile.username.includes('@') ? profile.username : `@${profile.username}`) : null} onSignOut={() => forgetThisPhone().then(signOut)}>
      <Card onPress={() => router.push('/tourist/wallet')} className="flex-row items-center gap-4">
        <IconTile Icon={Wallet} tone="warning" size={52} />
        <View className="flex-1">
          <Label>{t('Kadao credit')}</Label>
          <Text weight="extrabold" className="text-2xl">{pesoExact(credit ?? 0)}</Text>
          <Text className="text-xs text-muted">{t('From cancelled bookings and promos. Pays for rides, and Kadao’s fee on tours, stays and orders.')}</Text>
        </View>
      </Card>
      <MenuGroup title={t('My Kadao')}>
        <MenuRow Icon={UserRound} tone="primary" label={t('Account details and emergency contact')} onPress={() => router.push('/tourist/account')} />
        <MenuRow Icon={Wallet} tone="warning" label={t('Wallet and cash-out')} onPress={() => router.push('/tourist/wallet')} />
        <MenuRow Icon={Heart} tone="pink" label={t('Favorites')} onPress={() => router.push('/tourist/favorites')} />
        <MenuRow Icon={Bell} tone="primary" label={t('Notifications')} onPress={() => router.push('/tourist/updates')} />
      </MenuGroup>
      <MenuGroup title={t('My data')}>
        <MenuRow Icon={Download} tone="success" label={t('Download my data')} onPress={() => void shareMyData()} />
        <MenuRow Icon={Trash2} tone="danger" label={t('Delete account')} onPress={() => router.push('/tourist/delete-account')} />
      </MenuGroup>
    </AccountPage>
  );
}
