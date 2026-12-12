import { expect, it } from 'vitest';

import { frameBounds } from './map-frame';

it('tightens the camera around the driver and pickup as they get closer', () => {
  const pickup = { lat: 16.3897, lng: 119.8935 };
  const far = frameBounds([pickup, { ...pickup, lat: 16.35 }])!;
  const close = frameBounds([pickup, { ...pickup, lat: 16.3891 }])!;
  expect(close[3] - close[1]).toBeLessThan((far[3] - far[1]) / 10);
  expect(close[1]).toBeLessThan(16.3891);
  expect(close[3]).toBeGreaterThan(pickup.lat);
});

it('frames nothing without points', () => {
  expect(frameBounds([])).toBeNull();
});
