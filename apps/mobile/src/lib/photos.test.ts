import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn() }));

import { spotPhoto } from './photos';

describe('spotPhoto: a place shows its own photo or none', () => {
  it('gives the photo of a place that has one', () => {
    expect(spotPhoto('falls')).toMatch(/\/tour-stops\/falls\.webp$/);
  });

  it("never shows another place's photo", () => {
    expect(spotPhoto('a-place-without-a-photo')).toBeNull();
  });
});
