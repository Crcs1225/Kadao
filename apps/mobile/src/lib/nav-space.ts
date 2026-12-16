/** Phones with Back, Home and Recents buttons report about 48; a gesture line reports about 16 to 34. */
const BUTTONS_FROM = 40;

export const hasPhoneButtons = (bottomInset: number) => bottomInset >= BUTTONS_FROM;

/**
 * Space under the app's bottom bar, from what the phone reports for its own navigation:
 * - buttons: all of it, so the tabs never sit under them;
 * - a gesture line: a little less, because the line is thin and only swipes use that edge;
 * - nothing (hidden navigation): a small margin.
 */
export function navSpace(bottomInset: number) {
  if (hasPhoneButtons(bottomInset)) return bottomInset;
  return Math.max(bottomInset - 8, 10);
}
