"use client";

import {
  useSignInWithEmailPassword,
  type SignInResult as EmailSignInResult,
} from "@convex-dev/auth/methods/email-password/react";
import {
  useSignInWithUsernamePassword,
  type SignInWithUsernamePasswordResult,
} from "@convex-dev/auth/methods/username-password/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { Alert, btn, field } from "@/components/ui/console-ui";
import { cn } from "@/lib/cn";
import { touristReturnPath } from "@/lib/consoles";
import { AppIcon } from "@/components/ui/app-icon";

/**
 * Demo buttons sign in with the shared demo password. Shown in development; in a production build
 * only when NEXT_PUBLIC_DEMO_LOGINS=true (the hosted business demo). Never on the real launch.
 */
const SHOW_DEMO_LOGINS = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEMO_LOGINS === "true";
// Only present when the demo buttons are on, so a production build does not ship the shared password.
const DEMO_PASSWORD = SHOW_DEMO_LOGINS ? "Bolinao-Demo-2026" : "";
const DEMO = [
  { username: "driver01", label: "Driver (Ricardo)" },
  { username: "dispatcher", label: "TODA dispatcher" },
  { username: "admin", label: "Admin" },
  { username: "superadmin", label: "Super admin" },
  { username: "lgu", label: "LGU viewer" },
  { username: "resort", label: "Resort owner" },
  { username: "restaurant", label: "Restaurant owner" },
];

type Failure = Extract<SignInWithUsernamePasswordResult | EmailSignInResult, { status: "error" }>["userError"];

function describe(e: Failure): string {
  switch (e.error) {
    case "INVALID_CREDENTIALS":
    case "USER_NOT_FOUND":
      return "Wrong email, username or password.";
    case "RATE_LIMITED":
      return `Too many attempts. Try again in ${Math.ceil(e.retryAfterMs / 1000)} s.`;
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Wrong email, username or password.";
    case "OTHER_ERROR":
      return "Could not reach the server.";
    default:
      return "Sign-in failed.";
  }
}

/** Tourists use their email. Staff and demo accounts use a username. */
export function SignInForm() {
  const { signIn: signInWithUsername } = useSignInWithUsernamePassword(api.auth);
  const { signIn: signInWithEmail } = useSignInWithEmailPassword(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { signOut } = useAuthActions();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(demo?: { username: string; password: string }) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const identifier = login.trim();
      const result = demo
        ? await signInWithUsername(demo)
        : identifier.includes("@")
          ? await signInWithEmail({ email: identifier, password })
          : await signInWithUsername({ username: identifier, password });
      if (result.status !== "complete") return setError(describe(result.userError));
      try {
        await ensureProfile({});
      } catch {
        // Do not leave a half-signed-in session behind.
        await signOut().catch(() => undefined);
        return setError("This account has no Kadao profile.");
      }
      const returnTo = touristReturnPath(new URLSearchParams(window.location.search).get("returnTo"));
      window.location.replace(returnTo ? `/console?returnTo=${encodeURIComponent(returnTo)}` : "/console");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-cream px-4 py-8 sm:p-10">
      <div className="w-full max-w-md space-y-5">
        <Link href="/" className="mx-auto flex w-fit items-center gap-2 text-xl font-extrabold tracking-tight text-ink">
          <AppIcon size={36} />
          Kadao
        </Link>
        <Card className="space-y-6 p-6 sm:p-8">
          <header className="space-y-1.5 text-center">
            <h1 className="text-2xl font-extrabold tracking-tight">Sign in</h1>
            <p className="text-sm text-muted">Use your Kadao email or username and password.</p>
          </header>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label className="grid gap-1.5 text-sm font-semibold">
              Email or username
              <input
                className={cn(field, "h-11 border-slate-300 text-base")}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={login}
                onChange={(e) => setLogin(e.target.value)}
              />
            </label>
            <div className="space-y-1.5">
              <label htmlFor="sign-in-password" className="block text-sm font-semibold">Password</label>
              <div className="relative">
                <input
                  id="sign-in-password"
                  className={cn(field, "h-11 border-slate-300 pr-12 text-base")}
                  type={passwordVisible ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="button" aria-label={passwordVisible ? "Hide password" : "Show password"} aria-controls="sign-in-password"
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-input text-muted hover:text-ink"
                  onClick={() => setPasswordVisible(!passwordVisible)}>
                  {passwordVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>
            {error ? <Alert>{error}</Alert> : null}
            <button
              type="submit"
              disabled={pending || !login.trim() || !password}
              className={cn(btn.primary, "h-11 w-full rounded-input")}
            >
              {pending ? "Signing in…" : "Sign in"}
            </button>
          </form>

          {SHOW_DEMO_LOGINS ? (
            <details className="border-t border-line pt-4">
              <summary className="cursor-pointer text-center text-sm font-semibold text-muted">Demo accounts</summary>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {DEMO.map((d) => (
                  <button
                    key={d.username}
                    type="button"
                    disabled={pending}
                    onClick={() => void submit({ username: d.username, password: DEMO_PASSWORD })}
                    className={cn(btn.outline, "md:min-h-11 hover:bg-primary-soft")}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </details>
          ) : null}
        </Card>
        <p className="text-center text-xs text-muted">By using Kadao you agree to the <Link href="/terms" className="font-semibold text-primary underline">Terms</Link> and <Link href="/privacy" className="font-semibold text-primary underline">Privacy policy</Link>.</p>
      </div>
    </main>
  );
}
