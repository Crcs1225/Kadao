import { ROLES } from '@kadao/core';
import { expect, it } from 'vitest';

import { otherRoles } from './role-options';

const usable = ROLES.filter((r) => r !== 'toda_dispatcher');

it('lets an account go from any of its roles to any other and back', () => {
  for (const from of usable) for (const to of usable) {
    if (from === to) continue;
    expect(otherRoles({ roles: [from, to], activeRole: from })).toEqual([to]);
    expect(otherRoles({ roles: [from, to], activeRole: to })).toEqual([from]);
  }
});

it('offers nothing to an account with one role', () => {
  expect(otherRoles({ roles: ['tourist'], activeRole: 'tourist' })).toEqual([]);
});
