import { ROLES, type Role } from '@kadao/core';

/** The switch row of each role. The dispatcher role is not used any more. */
export const ROLE_SWITCH_LABEL = {
  tourist: 'Switch to travelling',
  driver: 'Switch to driving',
  guide: 'Switch to guiding',
  resort: 'Switch to my resort',
  restaurant: 'Switch to my restaurant',
  admin: 'Switch to admin',
  super_admin: 'Switch to super admin',
  lgu_viewer: 'Switch to LGU reports',
  accountant: 'Switch to accounting',
} as const satisfies Partial<Record<Role, string>>;

export type SwitchRole = keyof typeof ROLE_SWITCH_LABEL;

/** The other roles this account can switch to. Every account page uses this list, so no role is a dead end. */
export function otherRoles(profile: { roles: readonly Role[]; activeRole: Role }): SwitchRole[] {
  return ROLES.filter((r): r is SwitchRole => r in ROLE_SWITCH_LABEL && r !== profile.activeRole && profile.roles.includes(r));
}
