export class SignOutTimeout extends Error {
  constructor() {
    super('Sign-out is taking too long. Check your connection and try again. Stay with this phone until you see the sign-in screen.');
  }
}

/** The auth client can wait indefinitely for HTTP revocation even with a working live connection. */
export async function waitForSignOut(operation: Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SignOutTimeout()), 15_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
