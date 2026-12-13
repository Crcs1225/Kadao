const GOOGLE_RETURN = /^kadao:\/\/\/?sso-callback\/?(?:[?#]|$)/i;

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  // Clerk's browser session consumes this URL. Keep the sign-in screen mounted
  // until it activates the session and navigates through the normal account gate.
  if (GOOGLE_RETURN.test(path)) return initial ? '/' : null;
  return path;
}
