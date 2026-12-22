/** A step before signing out (leaving the driver line) that never got an answer. The person is still signed in. */
export class SignOutTimeout extends Error {
  constructor() {
    super('Kadao could not take you offline, so you are still signed in. Check your signal and try again.');
  }
}

/** Convex keeps a mutation waiting for as long as there is no signal, so each step before signing out gets a limit. */
export async function within<T>(operation: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SignOutTimeout()), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

type SignOutSteps = {
  refreshToken: () => Promise<string | null | undefined> | string | null | undefined;
  /** Forget the session on this phone. */
  clear: () => Promise<void>;
  /** End the session on the server. */
  revoke: (refreshToken: string) => Promise<unknown>;
};

/**
 * Signs this phone out first and ends the session on the server after. The auth library does it the other way round,
 * over a request without a time limit, so on weak signal the person waited minutes. The live connection sends the
 * revocation, again after a reconnect if it must. It names the old session, so it cannot end a newer one.
 */
export async function signOutHere({ refreshToken, clear, revoke }: SignOutSteps) {
  const token = await refreshToken();
  await clear();
  if (token) void revoke(token).catch(() => undefined);
}
