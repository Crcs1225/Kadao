import { api } from '@kadao/backend/api';
import { colors, diagonal, gradients } from '@kadao/ui';
import { useAuthActions } from '@convex-dev/auth/react';
import { useConvex, useQuery } from 'convex/react';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Bell, CalendarCheck, ClipboardList, Compass, Download, FileText, Heart, HelpCircle, KeyRound, LogOut, MessageCircle, Trash2, UserRound, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import Constants from 'expo-constants';
import { Alert, Share, View } from 'react-native';

import { Avatar, Button, ConfirmDialog, enterStep, LargeTitleScreen, MenuGroup, MenuRow, MotionView, Text } from '@/components/ui';
import { Pressable } from '@/components/ui/gluestack';
import { errorMessage, pesoExact } from '@/lib/format';
import { useProfile } from '@/lib/session';

/** Draft 19 — Profile & Settings, adapted: "Wallet" is Credit (from cancellations/promos only, no top-up). */
export default function Profile() {
  const profile = useProfile();
  const details = useQuery(api.me.details, {});
  const credit = useQuery(api.bookings.creditBalance, {});
  const { signOut } = useAuthActions();
  const convex = useConvex();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const handle = profile?.username.includes('@') ? profile.username : `@${profile?.username ?? ''}`;

  async function shareMyData() {
    try {
      const data = await convex.query(api.me.exportData, {});
      await Share.share({ title: 'My Kadao data', message: JSON.stringify(data, null, 2) });
    } catch (e) {
      Alert.alert('Could not prepare your data', errorMessage(e));
    }
  }

  async function logOut() {
    setLeaving(true);
    await signOut();
    setConfirmLogout(false);
    router.replace('/welcome');
  }

  return (
    <LargeTitleScreen back title="Profile">
      <MotionView entering={enterStep(0)} className="px-6 pt-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${profile?.name ?? 'Your'} profile. Edit details`}
          onPress={() => router.push('/tourist/account')}
          className="data-[active=true]:scale-[0.97]">
          <LinearGradient colors={[...gradients.ride]} start={diagonal.start} end={diagonal.end} style={{ borderRadius: 28, padding: 20 }}>
            <View className="flex-row items-center gap-4">
              <Avatar name={profile?.name ?? '?'} photoUrl={details?.photoUrl} size={64} />
              <View className="min-w-0 flex-1">
                <Text weight="extrabold" numberOfLines={1} className="text-xl text-white">
                  {profile?.name}
                </Text>
                <Text numberOfLines={1} className="text-sm text-white/80">
                  {handle}
                </Text>
              </View>
            </View>
            <View className="mt-5 flex-row items-center justify-between rounded-field bg-white/15 px-4 py-3">
              <View>
                <Text weight="semibold" className="text-xs uppercase tracking-wider text-white/75">
                  Kadao credit
                </Text>
                <Text weight="extrabold" className="text-2xl text-white">
                  {pesoExact(credit ?? 0)}
                </Text>
              </View>
              <Button
                title="Wallet"
                variant="outline"
                className="min-h-10 border-white/40 bg-white/10 px-4"
                textClassName="text-sm text-white"
                onPress={() => router.push('/tourist/wallet')}
              />
            </View>
            <Text className="mt-2 text-xs text-white/70">From cancelled bookings and promos. Used for booking fees.</Text>
          </LinearGradient>
        </Pressable>
      </MotionView>

      <View className="mt-6 gap-6 px-6">
        <MotionView entering={enterStep(2)}>
          <MenuGroup title="Travel">
            <MenuRow
              Icon={CalendarCheck}
              tone="primary"
              label="My bookings"
              hint="Rides, stays, tours and orders"
              onPress={() => router.push('/tourist/bookings')}
            />
            <MenuRow Icon={ClipboardList} tone="accent" label="My trip plan" hint="Places you want to see" onPress={() => router.push('/tourist/plan')} />
            <MenuRow Icon={Heart} tone="pink" label="Favorites" onPress={() => router.push('/tourist/favorites')} />
            <MenuRow Icon={Compass} tone="primary" label="Travel interests" onPress={() => router.push('/tourist/interests')} />
            <MenuRow Icon={Bell} tone="accent" label="Notifications" onPress={() => router.push('/tourist/updates')} />
            <MenuRow Icon={MessageCircle} tone="primary" label="Messages" onPress={() => router.push('/messages')} />
          </MenuGroup>
        </MotionView>
        <MotionView entering={enterStep(3)}>
          <MenuGroup title="Account">
            <MenuRow
              Icon={UserRound}
              tone="primary"
              label="Account details"
              hint="Name, mobile and emergency contact"
              onPress={() => router.push('/tourist/account')}
            />
            <MenuRow Icon={Wallet} tone="success" label="Wallet and cash-out" onPress={() => router.push('/tourist/wallet')} />
            <MenuRow Icon={KeyRound} tone="warning" label="Change password" onPress={() => router.push('/change-password')} />
          </MenuGroup>
        </MotionView>
        <MotionView entering={enterStep(4)}>
          <MenuGroup title="Privacy and help">
            <MenuRow Icon={FileText} label="Legal and privacy" onPress={() => router.push('/legal')} />
            <MenuRow Icon={HelpCircle} label="Help & Support" onPress={() => router.push('/account-request')} />
            <MenuRow Icon={Download} label="Download my data" onPress={() => void shareMyData()} />
            <MenuRow Icon={Trash2} danger label="Delete account" onPress={() => router.push('/tourist/delete-account')} />
          </MenuGroup>
        </MotionView>

        <MotionView entering={enterStep(5)}>
          <Button
            title="Log out"
            variant="outline"
            icon={<LogOut size={18} color={colors.danger} />}
            textClassName="text-danger"
            onPress={() => setConfirmLogout(true)}
          />
        </MotionView>
        <Text className="text-center text-xs text-faint">{`Kadao ${Constants.expoConfig?.version ?? ''}`}</Text>
      </View>

      <ConfirmDialog
        open={confirmLogout}
        icon={<LogOut size={24} color={colors.danger} />}
        tone="danger"
        title="Log out of Kadao?"
        message="Your bookings stay saved. Sign in again any time."
        confirmLabel="Log out"
        loading={leaving}
        onConfirm={() => void logOut()}
        onClose={() => setConfirmLogout(false)}
      />
    </LargeTitleScreen>
  );
}
