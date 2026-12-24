import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Download, FileText, Handshake, HelpCircle, KeyRound, LogOut, Mail, Trash2, UserRoundPen } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Alert, Linking } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Button, Chip, ConfirmDialog, enterStep, ErrorText, LargeTitleScreen, MenuGroup, MenuRow, MotionView, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useLanguage, useT } from '@/lib/i18n';
import { colors, diagonal, gradients } from '@kadao/ui';

import { ProfilePhoto } from './profile-photo';
import { RoleSwitch } from './role-switch';
import { useShareMyData } from './use-share-my-data';

/** The Account page of every role: who is signed in, the role's own groups, then language, help and log out. */
export function AccountPage({ name, detail, stats, children, onSignOut }: { name: string; detail?: string | null; stats?: { label: string; value: string }[]; children?: ReactNode; onSignOut: () => Promise<unknown> }) {
  const t = useT();
  const { lang, setLang } = useLanguage();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const share = useShareMyData();

  async function shareMyData() {
    setError(null);
    try {
      await share();
    } catch (e) {
      Alert.alert(t('Could not prepare your data'), errorMessage(e));
    }
  }

  async function leave() {
    if (leaving) return;
    setLeaving(true);
    setError(null);
    try {
      await onSignOut();
      router.replace('/sign-in');
    } catch (e) {
      setError(errorMessage(e));
      setConfirmLeave(false);
      setLeaving(false);
    }
  }

  return (
    <LargeTitleScreen title={t('Account')}>
      <MotionView entering={enterStep(0)} className="px-6 pt-2">
        <LinearGradient colors={[...gradients.ride]} start={diagonal.start} end={diagonal.end} style={{ borderRadius: 28, padding: 20 }}>
          <Box className="flex-row items-center gap-4">
            <ProfilePhoto name={name} size={64} />
            <Box className="min-w-0 flex-1">
              <Text weight="extrabold" numberOfLines={2} className="text-xl leading-6 text-white">{name}</Text>
              {detail ? <Text numberOfLines={2} className="mt-0.5 text-sm text-white/80">{detail}</Text> : null}
            </Box>
          </Box>
          {stats?.length ? (
            <Box className="mt-5 flex-row gap-3">
              {stats.map((stat) => (
                <Box key={stat.label} className="min-w-0 flex-1 rounded-field bg-white/15 px-4 py-3">
                  <Text weight="semibold" numberOfLines={1} className="text-xs text-white/80">{stat.label}</Text>
                  <Text weight="extrabold" numberOfLines={1} adjustsFontSizeToFit className="text-lg text-white">{stat.value}</Text>
                </Box>
              ))}
            </Box>
          ) : null}
        </LinearGradient>
      </MotionView>
      <Box className="mt-6 gap-6 px-6">
        {children}
        <RoleSwitch title={t('Switch role')} />
        <MenuGroup title={t('Settings')}>
          <MenuRow Icon={UserRoundPen} label={t('My details')} onPress={() => router.push('/my-details')} />
          <MenuRow Icon={KeyRound} label={t('Change password')} onPress={() => router.push('/change-password')} />
          <MenuRow Icon={Handshake} label={t('Work with Kadao')} onPress={() => router.push('/request-access')} />
        </MenuGroup>
        <MenuGroup title={t('Language')}>
          <Box className="flex-row gap-2 px-4 py-3">
            <Chip label="English" selected={lang === 'en'} onPress={() => setLang('en')} />
            <Chip label="Filipino" selected={lang === 'fil'} onPress={() => setLang('fil')} />
          </Box>
        </MenuGroup>
        <MenuGroup title={t('My data')}>
          <MenuRow Icon={Download} tone="success" label={t('Download my data')} onPress={() => void shareMyData()} />
          <MenuRow Icon={Trash2} danger label={t('Delete account')} onPress={() => router.push('/delete-account')} />
        </MenuGroup>
        <MenuGroup title={t('Privacy and help')}>
          <MenuRow Icon={FileText} label={t('Legal and privacy')} onPress={() => router.push('/legal')} />
          <MenuRow Icon={HelpCircle} label={t('Help & Support')} onPress={() => router.push('/account-request')} />
          <MenuRow Icon={Mail} label={t('Write to support')} hint="support@kadao.app" onPress={() => void Linking.openURL('mailto:support@kadao.app').catch(() => setError(t('Write to support@kadao.app.')))} />
        </MenuGroup>
        <ErrorText>{error ? t(error) : null}</ErrorText>
        <Button title={t('Log out')} variant="outline" icon={<LogOut size={18} color={colors.danger} />} textClassName="text-danger" onPress={() => setConfirmLeave(true)} />
        <Text className="text-center text-xs text-faint">{`Kadao ${Constants.expoConfig?.version ?? ''}`}</Text>
      </Box>
      <ConfirmDialog open={confirmLeave} tone="danger" icon={<LogOut size={24} color={colors.danger} />}
        title={t('Log out of Kadao?')} message={t('Sign in again any time.')} confirmLabel={t('Log out')}
        loading={leaving} onConfirm={() => void leave()} onClose={() => setConfirmLeave(false)} />
    </LargeTitleScreen>
  );
}
