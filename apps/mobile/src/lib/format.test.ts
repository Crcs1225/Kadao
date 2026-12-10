import { ConvexError } from 'convex/values';
import { describe, expect, it } from 'vitest';

import { errorMessage } from './format';

/** The sentences themselves are tested in packages/core errors.test.ts. */
describe('phone error messages', () => {
  it('unwraps backend errors; anything else is most likely the connection', () => {
    expect(errorMessage(new ConvexError({ code: 'already_partner' }))).toMatch(/already work with Kadao/);
    expect(errorMessage(new Error('network'))).toMatch(/connection/);
  });
});
