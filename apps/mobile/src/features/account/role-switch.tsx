import { api } from '@kadao/backend/api';
import { useMutation } from 'convex/react';
import { router } from 'expo-router';
import { Calculator, CarFront, Compass, Hotel, Landmark, Shield, ShieldCheck, UserCheck, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';

import { ErrorText, MenuGroup, MenuRow } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useProfile } from '@/lib/session';

import { otherRoles, ROLE_SWITCH_LABEL, type SwitchRole } from './role-options';

const ROLE = {
  tourist: { Icon: Compass, tone: 'primary' },
  driver: { Icon: CarFront, tone: 'success' },
  guide: { Icon: UserCheck, tone: 'accent' },
  resort: { Icon: Hotel, tone: 'pink' },
  restaurant: { Icon: UtensilsCrossed, tone: 'warning' },
  admin: { Icon: Shield, tone: 'primary' },
  super_admin: { Icon: ShieldCheck, tone: 'accent' },
  lgu_viewer: { Icon: Landmark, tone: 'primary' },
  accountant: { Icon: Calculator, tone: 'success' },
} as const satisfies Record<SwitchRole, unknown>;

/** One account, several jobs: a group of rows to switch to the person's other roles. Nothing for a single role. */
export function RoleSwitch({ title }: { title?: string }) {
  const t = useT();
  const profile = useProfile();
  const switchRole = useMutation(api.me.switchRole);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!profile) return null;
  const others = otherRoles(profile);

  async function go(role: SwitchRole) {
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

  if (!others.length) return null;
  return (
    <>
    <MenuGroup title={title}>
      {others.map((role) => <MenuRow key={role} Icon={ROLE[role].Icon} tone={ROLE[role].tone} label={t(ROLE_SWITCH_LABEL[role])} onPress={() => void go(role)} />)}
    </MenuGroup>
    <ErrorText>{error}</ErrorText>
    </>
  );
}
