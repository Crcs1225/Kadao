/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkPassword, PAPER_LABEL, PARTNER_FORMS, STATUS_LABELS, TRIP_LABEL, VEHICLE_LABEL } from '@kadao/core';
import { describe, expect, it } from 'vitest';

import { FIL } from './fil';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const SCREENS = [
  'features/dispatch/location-disclosure.tsx', 'features/home/stories.tsx', 'features/dispatch/driver-home-screen.tsx', 'features/dispatch/offer-sheet.tsx', 'features/dispatch/extras-controls.tsx', '../../../packages/core/src/driverDay.ts', 'features/booking/extras-card.tsx', 'features/earnings/earnings-screen.tsx',
  'features/booking/book-ride-screen.tsx', 'features/booking/saved-rides.tsx', 'features/booking/checkout-screen.tsx', 'features/booking/booking-detail-screen.tsx',
  'features/home/tourist-home-screen.tsx', 'features/explore/explore-screen.tsx', 'features/explore/recent-searches.tsx', 'features/explore/explore-map.tsx', 'features/booking/trips-screen.tsx', 'features/account/booking-row.tsx', 'features/account/account-page.tsx', 'features/account/tourist-profile-screen.tsx', 'features/account/tourist-account-screen.tsx',
  'features/updates/updates-screen.tsx', 'features/restaurants/cart-screen.tsx', 'features/restaurants/restaurant-screen.tsx', 'features/restaurants/restaurants-screen.tsx', 'features/dispatch/driver-account-screen.tsx', 'components/ui/forms.tsx', 'features/offline/start-screen.tsx', 'features/offline/trip-steps.tsx', 'features/offline/waiting-note.tsx', 'features/safety/sos-panel.tsx', 'features/safety/sos-screen.tsx', 'components/date-calendar.tsx', 'components/time-field.tsx', 'components/bot-check.tsx', 'features/account/profile-photo.tsx', 'features/partners/partner-screen.tsx', 'features/partners/partner-form-screen.tsx', 'features/auth/password-field.tsx', 'features/auth/auth-header.tsx',
  'features/booking/fare-breakdown.tsx', 'features/booking/contact-buttons.tsx', 'features/booking/late-driver-card.tsx',
  'features/dispatch/countdown-ring.tsx', 'components/ui/bottom-nav.tsx', 'components/ui/status-screens.tsx', 'app/+not-found.tsx', 'features/auth/clerk-sign-in-screen.tsx',
  'features/auth/welcome-screen.tsx', 'features/home/weather-card.tsx', 'features/home/getting-started.tsx', 'features/plan/trip-plan-screen.tsx', 'features/live/live-screen.tsx',
  'features/maps/maplibre-live-map.tsx', 'features/maps/embedded-live-map.tsx', 'features/maps/live-map.native.tsx',
  'features/booking/trip-map.tsx', 'features/places/spot-detail-screen.tsx', 'features/restaurants/order-claim.tsx', 'components/ui/feedback.tsx', 'features/listings/listing-contacts.tsx', 'features/listings/listing-inquiry-form.tsx', 'features/guides/free-people.tsx', 'features/listings/share-button.tsx', 'features/account/verification-checklist.tsx', 'features/trust/stay-check.tsx', 'features/trust/recommended.tsx', 'features/trust/partner-cards.tsx',
  'components/qr-scanner.tsx', 'features/check-in/check-in-pass.tsx', 'features/check-in/check-in-scan-button.tsx',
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

  it('cover labels kept in tables and shared packages', () => {
    const tables = ['features/booking/booking-detail-screen.tsx', 'features/home/tourist-home-screen.tsx', 'features/explore/explore-screen.tsx', 'features/booking/trips-screen.tsx', 'features/updates/updates-screen.tsx', 'features/booking/book-ride-screen.tsx', 'features/resorts/tier-badge.ts', 'components/ui/bottom-nav.tsx'];
    const labels = tables.flatMap((file) => [...readFileSync(join(__dirname, '..', file), 'utf8').matchAll(/\b(?:title|body|label|hint): (['"])((?:\\.|(?!\1).)+)\1/g)].map((m) => m[2]!));
    const reports = readFileSync(join(__dirname, '../../../../packages/backend/convex/safety.ts'), 'utf8');
    labels.push(...[...reports.matchAll(/label: "([^"]+)", serious/g)].map((m) => m[1]!), ...Object.values(TRIP_LABEL), ...Object.values(VEHICLE_LABEL), ...Object.values(PAPER_LABEL), ...checkPassword('x').rules.map((r) => r.label), 'Weak', 'Fair', 'Good', 'Strong');
    for (const f of Object.values(PARTNER_FORMS)) labels.push(f.title, f.intro, f.need, f.terms, ...f.files.map((x) => x.label), ...f.fields.flatMap((x) => [x.label, ...(x.hint ? [x.hint] : []), ...(x.choices ?? []).map((c) => c.label)]));
    expect(labels.length).toBeGreaterThan(40);
    expect(labels.filter((text) => FIL[text] === undefined)).toEqual([]);
  });

  it('cover every booking status word', () => {
    expect(STATUS_LABELS.length).toBeGreaterThan(25);
    expect(STATUS_LABELS.filter((text) => FIL[text] === undefined)).toEqual([]);
  });

  it('leave no plain English text on the tourist booking and profile screens', () => {
    for (const file of ['features/booking/booking-detail-screen.tsx', 'features/booking/book-ride-screen.tsx', 'features/booking/checkout-screen.tsx', 'features/booking/late-driver-card.tsx', 'features/booking/fare-breakdown.tsx', 'features/account/tourist-profile-screen.tsx']) {
      const src = readFileSync(join(__dirname, '..', file), 'utf8');
      const plain = [...src.matchAll(/>\s*([A-Z][a-z]+(?: [a-z']+)+[^<>{}]*)\s*</g)].map((m) => m[1]!.trim());
      const props = [...src.matchAll(/\b(?:title|placeholder|label|hint)="([^"]*[a-z][^"]*)"/g)].map((m) => m[1]!);
      // Brand names, language names and the support address stay as they are.
      expect([...plain, ...props].filter((text) => !['GCash', 'Maya', 'English', 'Filipino', 'support@kadao.app'].includes(text)), file).toEqual([]);
    }
  });
});
