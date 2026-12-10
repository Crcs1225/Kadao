/** Plain messages for the errors people meet with website (Clerk) accounts. */
const MESSAGES: Record<string, string> = {
  form_identifier_not_found: 'Wrong email or password.',
  form_password_incorrect: 'Wrong email or password.',
  form_identifier_exists: 'There is already an account with that email. Sign in instead.',
  form_code_incorrect: "That code didn't work. Check it and try again.",
  verification_expired: 'That code has expired. Ask for a new one.',
  verification_failed: 'Too many wrong codes. Ask for a new one.',
  too_many_requests: 'Too many attempts. Wait a few minutes and try again.',
  user_locked: 'Too many attempts. Wait a few minutes and try again.',
  form_password_pwned: 'That password was found in a data leak. Choose another.',
  form_param_format_invalid: 'Enter a valid email address.',
  strategy_for_user_invalid: 'This account has no password. Use "Continue with Google", or "Forgot password?" to make one.',
};

export function clerkErrorText(error: unknown): string {
  const first = (error as { errors?: { code?: string; longMessage?: string; message?: string }[] } | null)?.errors?.[0];
  const code = first?.code ?? (error as { code?: string } | null)?.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  return first?.longMessage ?? first?.message ?? 'Could not reach the server. Check your connection.';
}
