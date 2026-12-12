/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ConvexError } from 'convex/values';
import { describe, expect, it } from 'vitest';

import { errorMessage, messageForCode } from './format';

const GENERIC = 'Something went wrong. Please try again.';
const BACKEND = join(__dirname, '../../../../packages/backend/convex');
/** Backend modules the tourist, driver and guide app calls (plus the shared helpers they use). */
const PHONE_MODULES = ['bookings', 'dispatch', 'guides', 'restaurantOrders', 'restaurantClaims', 'refunds', 'media', 'me', 'safety', 'restaurantEvents', 'stayRefunds', 'favorites', 'resorts', 'restaurants', 'catalog', 'tours', 'touristDrivers', 'myBookings'];

function codesIn(source: string) {
  return [...source.matchAll(/code: "([a-z_]+)"/g)].map((m) => m[1]!);
}

describe('phone error messages', () => {
  it('turns a backend error code into its message, and anything unknown into a plain sentence', () => {
    expect(errorMessage(new ConvexError({ code: 'too_many_unpaid' }))).not.toBe(GENERIC);
    expect(errorMessage(new ConvexError({ code: 'no_such_code' }))).toBe(GENERIC);
    expect(errorMessage(new Error('network'))).toMatch(/connection/);
    expect(errorMessage(new TypeError('Cannot read property of undefined'))).toMatch(/try again/i);
    expect(messageForCode('account_has_credit')).toMatch(/cash it out/i);
  });

  it('has a message for every error the phone app can get from the backend', () => {
    const files = [
      ...PHONE_MODULES.map((m) => join(BACKEND, `${m}.ts`)),
      ...readdirSync(join(BACKEND, 'lib')).filter((f) => f.endsWith('.ts')).map((f) => join(BACKEND, 'lib', f)),
    ];
    const codes = new Set(files.flatMap((f) => codesIn(readFileSync(f, 'utf8'))));
    const missing = [...codes].filter((code) => messageForCode(code) === GENERIC);
    expect(missing).toEqual([]);
  });
});
