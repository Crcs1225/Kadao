import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useAuthActions } from '@convex-dev/auth/react';
import { useConvex, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Bell, CalendarCheck, ChevronRight, Download, FileText, Heart, HelpCircle, Info, KeyRound, LogOut, ReceiptText, ShieldCheck, Trash2, UserRound, Wallet, type LucideIcon } from 'lucide-react-native';
import { Alert, Pressable, Share, View } from 'react-native';

import { Avatar, Badge, Card, Chip, Header, Label, Screen, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useProfile } from '@/lib/session';
import { forgetThisPhone } from '@/lib/push';
import { openWebPage } from '@/lib/web';
import { useLanguage, useT } from '@/lib/i18n';

/** Draft 19 — Profile & Settings, adapted: "Wallet" is Credit (from cancellations/promos only, no top-up). */
export default function Profile() {
  const t = useT();
  const { lang, setLang } = useLanguage();
  const profile = useProfile();
  const credit = useQuery(api.bookings.creditBalance, {});
  const { signOut } = useAuthActions();
  const convex = useConvex();

  async function shareMyData() {
    try {
      const data = await convex.query(api.me.exportData, {});
      await Share.share({ title: 'My Kadao data', message: JSON.stringify(data, null, 2) });
    } catch (e) {
      Alert.alert('Could not prepare your data', errorMessage(e));
    }
  }

  return (
    <Screen header={<Header title={t("Profile")} />}>
      <View className="items-center gap-2 px-6 pt-2">
        <Avatar name={profile?.name ?? '?'} size={88} />
        <Text weight="extrabold" className="mt-2 text-xl">
          {profile?.name}
        </Text>
        <Text className="text-sm text-muted">{profile?.username.includes('@') ? profile.username : `@${profile?.username ?? ''}`}</Text>
      </View>

      <View className="mt-6 px-6">
        <Card className="flex-row items-center gap-4">
          <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft">
            <Wallet size={22} color={colors.primary} />
          </View>
          <View className="flex-1">
            <Label>{t("Credit")}</Label>
            <Text weight="extrabold" className="text-2xl">
              {pesoExact(credit ?? 0)}
            </Text>
            <Text className="text-xs text-muted">{t("From cancelled bookings and promos. Pays for rides, and Kadao’s fee on tours, stays and orders.")}</Text>
          </View>
        </Card>
      </View>

      <View className="mt-6 gap-2 px-6">
        <Label className="mb-1">{t("Language")}</Label>
        <View className="flex-row gap-2">
          <Chip label="English" selected={lang === 'en'} onPress={() => setLang('en')} />
          <Chip label="Filipino" selected={lang === 'fil'} onPress={() => setLang('fil')} />
        </View>
      </View>

      <View className="mt-6 gap-2 px-6">
        <Label className="mb-1">{t("Account")}</Label>
        <Row Icon={CalendarCheck} label={t("My bookings")} onPress={() => router.push('/tourist/bookings')} />
        <Row Icon={UserRound} label={t("Account details and emergency contact")} onPress={() => router.push('/tourist/account')} />
        <Row Icon={Wallet} label={t("Wallet and cash-out")} onPress={() => router.push('/tourist/wallet')} />
        <Row Icon={Heart} label={t("Favorites")} onPress={() => router.push('/tourist/favorites')} />
        <Row Icon={Bell} label={t("Notifications")} onPress={() => router.push('/tourist/updates')} />
        <Row Icon={KeyRound} label={t("Change password")} onPress={() => router.push('/change-password')} />
        <Row Icon={HelpCircle} label={t("Help & Support")} hint={t("Soon")} />
        <Row Icon={Download} label={t("Download my data")} onPress={() => void shareMyData()} />
        <Row Icon={Trash2} label={t("Delete account")} onPress={() => router.push('/tourist/delete-account')} />

        <Label className="mb-1 mt-4">{t("About and legal")}</Label>
        <Row Icon={Info} label={t("About Kadao")} onPress={() => void openWebPage('/about')} />
        <Row Icon={ShieldCheck} label={t("Privacy policy")} onPress={() => void openWebPage('/privacy')} />
        <Row Icon={FileText} label={t("Terms of service")} onPress={() => void openWebPage('/terms')} />
        <Row Icon={ReceiptText} label={t("Refund policy")} onPress={() => void openWebPage('/refunds')} />
        <Pressable onPress={() => void forgetThisPhone().then(() => signOut()).then(() => router.replace('/sign-in'))} className="mt-4 min-h-14 flex-row items-center gap-4 rounded-card bg-danger-soft px-5 active:opacity-80">
          <LogOut size={20} color={colors.danger} />
          <Text weight="bold" className="text-danger">
            {t("Log Out")}
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

function Row({ Icon, label, hint, onPress }: { Icon: LucideIcon; label: string; hint?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} className="min-h-14 flex-row items-center gap-4 rounded-card border border-line bg-white px-5 active:opacity-80">
      <Icon size={20} color={colors.muted} />
      <Text weight="semibold" className="flex-1">
        {label}
      </Text>
      {hint ? <Badge label={hint} tone="neutral" /> : <ChevronRight size={18} color={colors.faint} />}
    </Pressable>
  );
}
