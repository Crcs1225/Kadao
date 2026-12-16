import { describe, expect, it } from 'vitest';

import { keyboardSpace } from './keyboard-space';

const base = { pageBottom: 800, keyboardTop: 500, keyboardHeight: 276, screenHeight: 800, navBar: 24, android: true };

describe('keyboardSpace', () => {
  it('is nothing while the keyboard is closed', () => expect(keyboardSpace({ ...base, keyboardHeight: 0 })).toBe(0));
  it('covers the keyboard and the navigation bar on a page that fills the screen', () => expect(keyboardSpace(base)).toBe(300));
  it('works when the phone reports the bottom of the screen as the top of the keyboard', () =>
    expect(keyboardSpace({ ...base, keyboardTop: 776 })).toBe(300));
  it('adds nothing when the system already made the window shorter', () => expect(keyboardSpace({ ...base, pageBottom: 500 })).toBe(0));
  it('counts only the covered part of a page that ends above the tabs', () => expect(keyboardSpace({ ...base, pageBottom: 730 })).toBe(230));
  it('uses the reported top on iPhone', () =>
    expect(keyboardSpace({ pageBottom: 844, keyboardTop: 508, keyboardHeight: 336, screenHeight: 844, navBar: 34, android: false })).toBe(336));
});
