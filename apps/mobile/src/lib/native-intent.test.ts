import { describe, expect, it } from 'vitest';

import { redirectSystemPath } from '../app/+native-intent';

describe('Kadao native sign-in callback', () => {
  const callback = 'kadao://sso-callback?rotating_token_nonce=test';

  it('leaves the in-progress sign-in screen mounted for Clerk', () => {
    expect(redirectSystemPath({ path: callback, initial: false })).toBeNull();
  });

  it('opens the normal account gate when the app was closed', () => {
    expect(redirectSystemPath({ path: callback, initial: true })).toBe('/');
  });

  it('preserves other deep links', () => {
    for (const path of ['kadao://reset-password?token=test', 'kadao://tourist/live', 'kadao://sso-callback-extra', 'https://kadao.app/sso-callback']) {
      expect(redirectSystemPath({ path, initial: false })).toBe(path);
    }
  });
});
