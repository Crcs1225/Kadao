import { tripDistanceKm } from '@kadao/core';
import { describe, expect, it } from 'vitest';

import { pickupDemoAt, PICKUP_DEMO_TARGET } from './pickup-demo';

describe('driver pickup preview', () => {
  it('moves at about 30 km/h and stops at the pickup pin', () => {
    const start = pickupDemoAt(0);
    const later = pickupDemoAt(12_000);
    expect(tripDistanceKm(start.position, later.position)).toBeCloseTo(0.1, 3);
    expect(later.etaMinutes).toBeLessThanOrEqual(start.etaMinutes);
    expect(pickupDemoAt(300_000)).toEqual({ position: PICKUP_DEMO_TARGET, etaMinutes: 0 });
  });
});
