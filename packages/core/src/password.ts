/**
 * Password rules for new passwords (sign-up, reset, change), shared by mobile and web.
 *
 * The server (Convex Auth) enforces, and cannot be configured beyond:
 *   10–100 characters, no leading/trailing spaces, not one of the most common passwords.
 * On top of that the app requires: not containing the user's email name, name or the app's name.
 * Following NIST guidance there are no forced symbol/uppercase rules; variety only raises the meter.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 100;

export type PasswordRuleId = "length" | "spaces" | "personal" | "variety";

export interface PasswordRule {
  id: PasswordRuleId;
  label: string;
  ok: boolean;
  /** Required rules block submit; the others only raise the strength meter. */
  required: boolean;
}

export interface PasswordCheck {
  rules: PasswordRule[];
  /** 0 = empty, 1 = weak, 2 = fair, 3 = good, 4 = strong. */
  score: 0 | 1 | 2 | 3 | 4;
  label: "" | "Weak" | "Fair" | "Good" | "Strong";
  /** All required rules pass (the server may still reject a very common password). */
  acceptable: boolean;
}

/** Words that make a password easy to guess for this user. */
export interface PasswordContext {
  email?: string;
  name?: string;
  username?: string;
}

const APP_WORDS = ["kadao", "bolinao", "password"];

function personalWords({ email, name, username }: PasswordContext): string[] {
  const words = new Set<string>(APP_WORDS);
  const add = (w: string | undefined) => {
    const v = (w ?? "").toLowerCase().trim();
    if (v.length >= 3) words.add(v);
  };
  add(email?.split("@")[0]);
  add(username?.includes("@") ? username.split("@")[0] : username);
  for (const part of (name ?? "").split(/\s+/)) add(part);
  return [...words];
}

function classesUsed(password: string): number {
  return [/\p{Ll}/u, /\p{Lu}/u, /\p{Nd}/u, /[^\p{L}\p{Nd}\s]/u, /\s/u].filter((re) => re.test(password)).length;
}

export function checkPassword(password: string, context: PasswordContext = {}): PasswordCheck {
  const length = [...password].length;
  const lower = password.toLowerCase();
  const containsPersonal = personalWords(context).some((w) => lower.includes(w));
  const variety = classesUsed(password);

  const rules: PasswordRule[] = [
    { id: "length", label: `At least ${PASSWORD_MIN_LENGTH} characters`, ok: length >= PASSWORD_MIN_LENGTH && length <= PASSWORD_MAX_LENGTH, required: true },
    { id: "spaces", label: "No space at the start or end", ok: password.length > 0 && !/^\s|\s$/u.test(password), required: true },
    { id: "personal", label: "Doesn't contain your name, email or the app's name", ok: password.length > 0 && !containsPersonal, required: true },
    { id: "variety", label: "Mix of letters, numbers or symbols (stronger)", ok: variety >= 3, required: false },
  ];

  if (password.length === 0) return { rules, score: 0, label: "", acceptable: false };

  const acceptable = rules.every((r) => !r.required || r.ok);
  let score: 1 | 2 | 3 | 4 = 1;
  if (acceptable) {
    // Length matters most; variety adds a step. A 4-word passphrase scores "Strong" without symbols.
    score = length >= 16 || (length >= 12 && variety >= 3) ? 4 : length >= 12 || variety >= 3 ? 3 : 2;
  }
  const label = (["", "Weak", "Fair", "Good", "Strong"] as const)[score];
  return { rules, score, label, acceptable };
}
