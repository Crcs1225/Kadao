/**
 * How much of a page the open keyboard covers, in points. Android draws the app behind the keyboard (edge to edge),
 * so a page has to leave this much empty at its bottom for its fields to stay visible.
 *
 * `pageBottom`: the page's bottom edge on the screen (smaller when the system already made the window shorter).
 * `keyboardTop`, `keyboardHeight`: from the keyboard event. Some Android phones report the bottom of the screen as the
 * keyboard's top, so it is also worked out from its height, which Android gives without the navigation bar.
 */
export function keyboardSpace({ pageBottom, keyboardTop, keyboardHeight, screenHeight, navBar, android }: {
  pageBottom: number; keyboardTop: number; keyboardHeight: number; screenHeight: number; navBar: number; android: boolean;
}) {
  if (keyboardHeight <= 0) return 0;
  const top = android ? Math.min(keyboardTop, screenHeight - navBar - keyboardHeight) : keyboardTop;
  return Math.max(0, Math.round(pageBottom - top));
}
