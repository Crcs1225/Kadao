import { ConvexError } from 'convex/values';
import { describe, expect, it } from 'vitest';

import { errorMessage, timeAgo } from './format';

/** The sentences themselves are tested in packages/core errors.test.ts. */
describe('phone error messages', () => {
  it('unwraps backend errors; anything else is most likely the connection', () => {
    expect(errorMessage(new ConvexError({ code: 'already_partner' }))).toMatch(/already work with Kadao/);
    expect(errorMessage(new Error('network'))).toMatch(/connection/);
  });
});

describe('time ago in lists', () => {
  it('goes from now to minutes, hours and days', () => {
    const now = 1_000_000_000_000;
    expect([0, 5 * 60_000, 3 * 3_600_000, 50 * 3_600_000].map((ago) => timeAgo(now - ago, now))).toEqual(['now', '5m', '3h', '2d']);
  });
});
