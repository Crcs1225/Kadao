import { expect, test } from 'vitest';
import { offerSoundUri } from './offer-sound';

test('a missing audio registry leaves the driver offer usable without sound', () => {
  expect(offerSoundUri(() => { throw new TypeError('getAssetByID'); })).toBeNull();
  expect(offerSoundUri(() => undefined)).toBeNull();
});

test('passes the resolved URI directly to the player', () => {
  expect(offerSoundUri(() => ({ uri: 'assets_audio_offeralert' }))).toBe('assets_audio_offeralert');
});
