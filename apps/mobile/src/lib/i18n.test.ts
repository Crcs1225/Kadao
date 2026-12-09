import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { FIL } from './fil';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const SCREENS = [
  'features/dispatch/driver-home-screen.tsx', 'features/dispatch/offer-sheet.tsx', 'features/earnings/earnings-screen.tsx',
  'features/booking/book-ride-screen.tsx', 'features/booking/checkout-screen.tsx', 'features/booking/booking-detail-screen.tsx',
  'features/booking/trips-screen.tsx', 'app/tourist/(tabs)/index.tsx', 'app/tourist/profile.tsx',
];

describe('Filipino translations (R-12)', () => {
  it('keep every placeholder of the English text', () => {
    for (const [en, fil] of Object.entries(FIL)) expect(placeholders(fil), en).toEqual(placeholders(en));
  });

  it('cover every t() text on the translated screens', () => {
    for (const file of SCREENS) {
      const src = readFileSync(join(__dirname, '..', file), 'utf8');
      for (const m of src.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
        const text = m[2]!.replace(/\\'/g, "'");
        expect(FIL[text], `${file}: ${text}`).toBeDefined();
      }
    }
  });
});
