import { expect, it } from 'vitest';

import { mapBounds, type MapPoint } from './live-map-data';

it('tightens the camera around the driver and pickup as they get closer', () => {
  const pickup: MapPoint = { id: 'pickup', label: 'Pickup', color: 'blue', lat: 16.3897, lng: 119.8935 };
  const driver = { ...pickup, id: 'driver', label: 'Driver', color: 'green' };
  const far = mapBounds([pickup, { ...driver, lat: 16.35 }]);
  const close = mapBounds([pickup, { ...driver, lat: 16.3891 }]);
  expect(close[3] - close[1]).toBeLessThan((far[3] - far[1]) / 10);
  expect(close[1]).toBeLessThan(16.3891);
  expect(close[3]).toBeGreaterThan(pickup.lat);
});
