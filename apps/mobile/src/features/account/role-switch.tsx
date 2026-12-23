import { api } from '@kadao/backend/api';
import { MOBILE_ROLES, type MobileRole } from '@kadao/core';
import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { CarFront, Compass, Hotel, Shield, ShieldCheck, UserCheck, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';

import { ErrorText, MenuGroup, MenuRow } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useProfile } from '@/lib/session';
import { openWebPage } from '@/lib/web';

const ROLE = {
  tourist: { label: 'Switch to travelling', Icon: Compass, tone: 'primary' },
  driver: { label: 'Switch to driving', Icon: CarFront, tone: 'success' },
  guide: { label: 'Switch to guiding', Icon: UserCheck, tone: 'accent' },
  admin: { label: 'Switch to admin', Icon: Shield, tone: 'primary' },
  super_admin: { label: 'Switch to super admin', Icon: ShieldCheck, tone: 'accent' },
} as const satisfies Record<MobileRole, unknown>;

/** One account, several jobs: a group of rows to switch to the person's other roles. Nothing for a single role. Businesses are run on the website. */
export function RoleSwitch({ title }: { title?: string }) {
  const t = useT();
  const profile = useProfile();
  const switchRole = useMutation(api.me.switchRole);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!profile) return null;
  const others = MOBILE_ROLES.filter((r) => r !== profile.activeRole && profile.roles.includes(r));

  async function go(role: MobileRole) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await switchRole({ role });
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!others.length && !profile.roles.includes('resort') && !profile.roles.includes('restaurant')) return null;
  return (
    <>
    <MenuGroup title={title}>
      {others.map((role) => <MenuRow key={role} Icon={ROLE[role].Icon} tone={ROLE[role].tone} label={t(ROLE[role].label)} onPress={() => void go(role)} />)}
      {profile.roles.includes('resort') ? <MenuRow Icon={Hotel} tone="pink" label={t('My resort (website)')} onPress={() => void openWebPage('/resort')} /> : null}
      {profile.roles.includes('restaurant') ? <MenuRow Icon={UtensilsCrossed} tone="warning" label={t('My restaurant (website)')} onPress={() => void openWebPage('/restaurant')} /> : null}
    </MenuGroup>
    <ErrorText>{error}</ErrorText>
    </>
  );
}
