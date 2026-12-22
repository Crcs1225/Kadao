import { router } from 'expo-router';
import { FileText, Handshake, Info, KeyRound, LogOut, Mail, ReceiptText, ShieldCheck, Trash2, UserRoundPen } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Chip, ErrorText, MenuRow, Screen, sky, Text, WaveHeader } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useLanguage, useT } from '@/lib/i18n';
import { openWebPage } from '@/lib/web';
import { colors } from '@kadao/ui';

import { ProfilePhoto } from './profile-photo';
import { RoleSwitch } from './role-switch';

export function MenuGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box className="gap-2">
      <Text weight="bold" accessibilityRole="header" className="mb-1 text-base">{title}</Text>
      {children}
    </Box>
  );
}

/** The Account page of every role: who is signed in, the role's own groups, then language, help and sign out. */
export function AccountPage({ name, detail, children, onSignOut, deleteRow = true }: { name: string; detail?: string | null; children?: ReactNode; onSignOut: () => Promise<unknown>; deleteRow?: boolean }) {
  const t = useT();
  const { lang, setLang } = useLanguage();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    if (leaving) return;
    setLeaving(true);
    setError(null);
    try {
      await onSignOut();
      router.replace('/sign-in');
    } catch (e) {
      setError(errorMessage(e));
      setLeaving(false);
    }
  }

  return (
    <Screen topColor={sky()[0]}>
      <WaveHeader boat={false}>
        <Box className="flex-row items-center gap-4">
          <ProfilePhoto name={name} />
          <Box className="flex-1">
            <Text weight="extrabold" accessibilityRole="header" className="text-2xl text-white" numberOfLines={2}>{name}</Text>
            {detail ? <Text className="text-sm text-white" numberOfLines={1}>{detail}</Text> : null}
          </Box>
        </Box>
      </WaveHeader>
      <Box className="gap-6 px-6">
        <MenuGroup title={t('Me and my work')}>
          <MenuRow Icon={UserRoundPen} tone="primary" label={t('Edit my name, mobile and contacts')} onPress={() => router.push('/my-details')} />
          <RoleSwitch />
          <MenuRow Icon={Handshake} tone="success" label={t('Work with Kadao')} onPress={() => router.push('/request-access')} />
        </MenuGroup>
        {children}
        <MenuGroup title={t('Language')}>
          <Box className="flex-row gap-2">
            <Chip label="English" selected={lang === 'en'} onPress={() => setLang('en')} />
            <Chip label="Filipino" selected={lang === 'fil'} onPress={() => setLang('fil')} />
          </Box>
        </MenuGroup>
        <MenuGroup title={t('Help and safety')}>
          <MenuRow Icon={KeyRound} tone="accent" label={t('Change password')} onPress={() => router.push('/change-password')} />
          <MenuRow Icon={Mail} tone="primary" label={t('Write to support')} onPress={() => void Linking.openURL('mailto:support@kadao.app').catch(() => setError(t('Write to support@kadao.app.')))} />
          <MenuRow Icon={Info} tone="primary" label={t('About Kadao')} onPress={() => void openWebPage('/about')} />
          <MenuRow Icon={ShieldCheck} tone="success" label={t('Privacy policy')} onPress={() => void openWebPage('/privacy')} />
          <MenuRow Icon={FileText} tone="warning" label={t('Terms of service')} onPress={() => void openWebPage('/terms')} />
          <MenuRow Icon={ReceiptText} tone="pink" label={t('Refund policy')} onPress={() => void openWebPage('/refunds')} />
          {deleteRow ? <MenuRow Icon={Trash2} tone="danger" label={t('Delete account')} onPress={() => router.push('/delete-account')} /> : null}
        </MenuGroup>
        <ErrorText>{error ? t(error) : null}</ErrorText>
        {leaving ? <ActivityIndicator color={colors.danger} /> : <MenuRow Icon={LogOut} tone="danger" label={t('Sign out')} onPress={() => void leave()} />}
      </Box>
    </Screen>
  );
}
