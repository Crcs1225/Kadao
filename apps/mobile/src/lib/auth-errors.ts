/** Messages for Convex Auth user errors (username and email methods). */
export type AuthUserError = { error: string; retryAfterMs?: number; minimumLength?: number; maximumLength?: number };

export function describeAuthError(e: AuthUserError): string {
  switch (e.error) {
    case 'INVALID_CREDENTIALS':
      return 'Wrong email, username or password.';
    case 'USER_NOT_FOUND':
      return 'No account with that username yet.';
    case 'EMAIL_NOT_FOUND':
      return 'No account with that email.';
    case 'EMAIL_TAKEN':
      return 'There is already an account with that email. Sign in, or use "Forgot password?".';
    case 'INVALID_EMAIL':
      return 'Enter a valid email address.';
    case 'RATE_LIMITED':
      return `Too many attempts. Try again in ${Math.ceil((e.retryAfterMs ?? 60_000) / 1000)} s.`;
    case 'PASSWORD_TOO_SHORT':
      return `Password must be at least ${e.minimumLength ?? 8} characters.`;
    case 'PASSWORD_TOO_LONG':
      return `Password must be at most ${e.maximumLength ?? 64} characters.`;
    case 'PASSWORD_HAS_SURROUNDING_WHITESPACE':
      return 'Password cannot start or end with a space.';
    case 'PASSWORD_TOO_COMMON':
      return 'That password is too common. Choose another.';
    case 'USERNAME_TOO_SHORT':
    case 'USERNAME_TOO_LONG':
    case 'USERNAME_HAS_SURROUNDING_WHITESPACE':
    case 'USERNAME_HAS_INVALID_CHARACTERS':
      return 'Check the username.';
    case 'USERNAME_TAKEN':
      return 'That username is taken.';
    case 'INVALID_CHALLENGE':
    case 'INCORRECT_CODE':
      return 'This link has expired or was already used. Ask for a new one.';
    case 'MISSING_SECRET':
      return 'Open this link on the phone where you asked for it, in the Bolinao app.';
    case 'OTHER_ERROR':
      return 'Could not reach the server. Check your connection.';
    default:
      return 'Something went wrong. Try again.';
  }
}
