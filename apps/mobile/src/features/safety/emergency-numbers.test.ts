import { describe, expect, it, vi } from 'vitest';

import { parseNumbers } from './emergency-numbers';

vi.mock('expo-secure-store', () => ({}));
vi.mock('convex/react', () => ({}));
vi.mock('@/lib/session', () => ({}));
vi.mock('@kadao/backend/api', () => ({ api: {} }));

describe('emergency numbers kept on the phone', () => {
  it('reads back what was saved, and nothing from a damaged copy', () => {
    const rows = [{ label: 'Rescue', number: '(075) 555 0100', verified: true }];
    expect(parseNumbers(JSON.stringify(rows))).toEqual(rows);
    for (const bad of [null, '', '{', '[]', '[null]', '[{"label":"Police"}]', '"911"']) expect(parseNumbers(bad)).toBeNull();
  });
});
