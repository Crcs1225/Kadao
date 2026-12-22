import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useSession } from '@/lib/auth';
import { forgetThisPhone } from '@/lib/push';
import { useMutation, useQuery } from 'convex/react';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { FileText, Globe, HelpCircle, KeyRound, LogOut, MessageCircle, Repeat, Trash2, UserRound, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Avatar, Button, ConfirmDialog, enterStep, InfoNote, LargeTitleScreen, MenuGroup, MenuRow, MotionView, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useProfile } from '@/lib/session';

const ROLE_LABEL: Record<string, string> = {
  tourist: 'Traveller',
  driver: 'Driver',
  guide: 'Local guide',
  resort: 'Stay owner',
  restaurant: 'Restaurant owner',
};

/**
 * Account tab shared by the work apps (driver, guide, stay and restaurant owners): who you are, switch to another
 * role you hold, change password, the website for setup tasks, and log out.
 */
export function RoleAccountScreen({ extra, webPath, beforeSignOut, onDuty, signOutDisabled }: {
  extra?: ReactNode;
  webPath?: string;
  beforeSignOut?: () => Promise<unknown>;
  onDuty?: boolean;
  signOutDisabled?: boolean;
}) {
  const profile = useProfile();
  const details = useQuery(api.me.details, {});
  const switchRole = useMutation(api.me.switchRole);
  const { signOut } = useSession();
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = (profile?.roles ?? []).filter((r) => r !== profile?.activeRole && ROLE_LABEL[r]);
  const site = process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://kadao.app';

  return (
    <LargeTitleScreen title="Account">
      <MotionView entering={enterStep(0)} className="px-6 pt-2">
        <Box className="overflow-hidden rounded-card-lg bg-primary">
          <Image source={require('../../../assets/images/bolinao-coast.webp')} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={['rgba(11,35,72,0.92)', 'rgba(11,35,72,0.48)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingHorizontal: 20, paddingVertical: 24 }}>
            <Box className="flex-row items-center gap-4">
              <Avatar name={profile?.name ?? '?'} photoUrl={details?.photoUrl} size={60} />
              <Box className="min-w-0 flex-1">
                <Text weight="extrabold" numberOfLines={1} className="text-xl text-white">
                  {profile?.name}
                </Text>
                <Text className="text-sm text-white/80">{`${ROLE_LABEL[profile?.activeRole ?? ''] ?? ''} · @${profile?.username ?? ''}`}</Text>
              </Box>
            </Box>
          </LinearGradient>
        </Box>
      </MotionView>

      <Box className="mt-6 gap-6 px-6">
        {extra}
        {others.length ? (
          <MotionView entering={enterStep(1)}>
            <MenuGroup title="Switch role">
              {others.map((r) => (
                <MenuRow
                  key={r}
                  Icon={Repeat}
                  tone="accent"
                  label={`Use Kadao as ${ROLE_LABEL[r]}`}
                  onPress={() => {
                    setError(null);
                    switchRole({ role: r as never })
                      .then(() => router.replace('/'))
                      .catch((e: unknown) => setError(errorMessage(e)));
                  }}
                />
              ))}
            </MenuGroup>
          </MotionView>
        ) : null}
        <MotionView entering={enterStep(2)}>
          <MenuGroup title="Settings">
            <MenuRow Icon={UserRound} tone="primary" label="Account details" onPress={() => router.push('/account-details')} />
            <MenuRow Icon={HelpCircle} label="Help & Support" onPress={() => router.push('/account-request')} />
            <MenuRow Icon={FileText} label="Legal and privacy" onPress={() => router.push('/legal')} />
            {profile?.activeRole === 'resort' || profile?.activeRole === 'restaurant' ? (
              <MenuRow Icon={MessageCircle} tone="primary" label="Messages" onPress={() => router.push('/messages')} />
            ) : null}
            <MenuRow Icon={KeyRound as LucideIcon} tone="warning" label="Change password" onPress={() => router.push('/change-password')} />
            <MenuRow Icon={Trash2} danger label="Delete account" onPress={() => router.push('/delete-account')} />
            {webPath ? (
              <MenuRow Icon={Globe} tone="primary" label="Open the web console" hint="Photos, permits, payouts and full setup" onPress={() => void Linking.openURL(site.replace(/\/$/, '') + webPath).catch((cause: unknown) => setError(errorMessage(cause)))} />
            ) : null}
          </MenuGroup>
        </MotionView>
        <MotionView entering={enterStep(3)}>
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <Button title={onDuty ? "Go off duty and log out" : "Log out"} variant="outline" disabled={signOutDisabled || leaving} icon={<LogOut size={18} color={colors.danger} />} textClassName="text-danger" onPress={() => setConfirm(true)} />
        </MotionView>
        <Text className="text-center text-xs text-faint">{`Kadao ${Constants.expoConfig?.version ?? ''}`}</Text>
      </Box>

      <ConfirmDialog
        open={confirm}
        tone="danger"
        icon={<LogOut size={24} color={colors.danger} />}
        title="Log out of Kadao?"
        message={onDuty ? "You will leave the terminal queue." : "Sign in again any time."}
        confirmLabel="Log out"
        loading={leaving}
        onConfirm={() => {
          if (leaving || signOutDisabled) return;
          setLeaving(true);
          setError(null);
          void Promise.resolve().then(beforeSignOut).then(forgetThisPhone).then(signOut)
            .then(() => router.replace('/welcome'))
            .catch((cause: unknown) => {
              setConfirm(false);
              setError(errorMessage(cause));
            })
            .finally(() => setLeaving(false));
        }}
        onClose={() => { if (!leaving) setConfirm(false); }}
      />
    </LargeTitleScreen>
  );
}
