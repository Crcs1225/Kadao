import { describe, expect, it } from 'vitest';

import { navSpace } from './nav-space';

describe('space under the bottom bar', () => {
  it('clears the phone’s own buttons', () => expect(navSpace(48)).toBe(48));
  it('keeps the tabs above a gesture line', () => {
    expect(navSpace(24)).toBe(16);
    expect(navSpace(34)).toBe(26);
  });
  it('stays small when the phone has no navigation on screen', () => expect(navSpace(0)).toBe(10));
});
