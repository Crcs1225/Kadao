import { api } from '@kadao/backend/api';
import { colors, diagonal, gradients } from '@kadao/ui';
import { useConvex, useQuery } from 'convex/react';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Bell, CalendarCheck, ClipboardList, Compass, Download, FileText, Handshake, Heart, HelpCircle, KeyRound, Languages, LogOut, Mail, MessageCircle, Trash2, UserRound, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import Constants from 'expo-constants';
import { Linking, Share } from 'react-native';

import { Avatar, Button, Chip, ConfirmDialog, enterStep, LargeTitleScreen, MenuGroup, MenuRow, MotionView, Text, useNotify } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { RoleSwitch } from '@/features/account/role-switch';
import { SafetyButton } from '@/features/safety/safety-button';
import { useSession } from '@/lib/auth';
import { errorMessage, pesoExact } from '@/lib/format';
import { useLanguage } from '@/lib/i18n';
import { forgetThisPhone } from '@/lib/push';
import { useProfile } from '@/lib/session';

/** Draft 19 — Profile & Settings, adapted: "Wallet" is Credit (from cancellations/promos only, no top-up). */
export function TouristProfileScreen() {
  const profile = useProfile();
  const details = useQuery(api.me.details, {});
  const credit = useQuery(api.bookings.creditBalance, {});
  const { signOut } = useSession();
  const { lang, setLang } = useLanguage();
  const notify = useNotify();
  const convex = useConvex();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const handle = profile?.username.includes('@') ? profile.username : `@${profile?.username ?? ''}`;

  async function shareMyData() {
    try {
      const data = await convex.query(api.me.exportData, {});
      await Share.share({ title: 'My Kadao data', message: JSON.stringify(data, null, 2) });
    } catch (e) {
      notify.error(`Could not prepare your data. ${errorMessage(e)}`);
    }
  }

  async function logOut() {
    setLeaving(true);
    try {
      await forgetThisPhone();
      await signOut();
      setConfirmLogout(false);
      router.replace('/welcome');
    } catch (e) {
      setLeaving(false);
      notify.error(errorMessage(e));
    }
  }

  return (
    <LargeTitleScreen title="Profile" barRight={<SafetyButton />}>
      <MotionView entering={enterStep(0)} className="px-6 pt-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${profile?.name ?? 'Your'} profile. Edit details`}
          onPress={() => router.push('/my-details')}
          className="data-[active=true]:scale-[0.97]">
          <LinearGradient colors={[...gradients.ride]} start={diagonal.start} end={diagonal.end} style={{ borderRadius: 28, padding: 20 }}>
            <Box className="flex-row items-center gap-4">
              <Avatar name={profile?.name ?? '?'} photoUrl={details?.photoUrl} size={64} />
              <Box className="min-w-0 flex-1">
                <Text weight="extrabold" numberOfLines={1} className="text-xl text-white">
                  {profile?.name}
                </Text>
                <Text numberOfLines={1} className="text-sm text-white/80">
                  {handle}
                </Text>
              </Box>
            </Box>
            <Box className="mt-5 flex-row items-center justify-between rounded-field bg-white/15 px-4 py-3">
              <Box>
                <Text weight="semibold" className="text-xs uppercase tracking-wider text-white/75">
                  Kadao credit
                </Text>
                <Text weight="extrabold" className="text-2xl text-white">
                  {pesoExact(credit ?? 0)}
                </Text>
              </Box>
              <Button
                title="Wallet"
                variant="outline"
                className="min-h-10 border-white/40 bg-white/10 px-4"
                textClassName="text-sm text-white"
                onPress={() => router.push('/tourist/wallet')}
              />
            </Box>
            <Text className="mt-2 text-xs text-white/70">From cancelled bookings and promos. Used for booking fees.</Text>
          </LinearGradient>
        </Pressable>
      </MotionView>

      <Box className="mt-6 gap-6 px-6">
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
            <MenuRow Icon={MessageCircle} tone="primary" label="Messages" onPress={() => router.navigate('/tourist/inbox')} />
          </MenuGroup>
        </MotionView>
        <MotionView entering={enterStep(3)}>
          <MenuGroup title="Account">
            <MenuRow
              Icon={UserRound}
              tone="primary"
              label="Account details"
              hint="Name, mobile and emergency contact"
              onPress={() => router.push('/my-details')}
            />
            <RoleSwitch />
            <MenuRow Icon={Handshake} tone="success" label="Work with Kadao" hint="Drive, guide or list your place" onPress={() => router.push('/request-access')} />
            <MenuRow Icon={Wallet} tone="success" label="Wallet and cash-out" onPress={() => router.push('/tourist/wallet')} />
            <MenuRow Icon={KeyRound} tone="warning" label="Change password" onPress={() => router.push('/change-password')} />
          </MenuGroup>
        </MotionView>
        <MotionView entering={enterStep(4)}>
          <MenuGroup title="Language">
            <Box className="flex-row items-center gap-3 px-4 py-3">
              <Languages size={20} color={colors.muted} />
              <Chip label="English" selected={lang === 'en'} onPress={() => setLang('en')} />
              <Chip label="Filipino" selected={lang === 'fil'} onPress={() => setLang('fil')} />
            </Box>
          </MenuGroup>
        </MotionView>
        <MotionView entering={enterStep(4)}>
          <MenuGroup title="Privacy and help">
            <MenuRow Icon={FileText} label="Legal and privacy" onPress={() => router.push('/legal')} />
            <MenuRow Icon={HelpCircle} label="Help & Support" onPress={() => router.push('/account-request')} />
            <MenuRow Icon={Mail} label="Write to support" hint="support@kadao.app" onPress={() => void Linking.openURL('mailto:support@kadao.app').catch(() => notify.error('Write to support@kadao.app.'))} />
            <MenuRow Icon={Download} label="Download my data" onPress={() => void shareMyData()} />
            <MenuRow Icon={Trash2} danger label="Delete account" onPress={() => router.push('/delete-account')} />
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
      </Box>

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
