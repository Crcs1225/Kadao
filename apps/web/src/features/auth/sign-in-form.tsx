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
import Link from "next/link";
import { useState } from "react";

import { AuthHeading, AuthShell } from "./auth-shell";
import { BotCheck, useBotCheck } from "@/components/bot-check";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/console-ui";
import { AuthButton, AuthField } from "@/components/ui/auth-controls";
import { touristReturnPath } from "@/lib/consoles";
import { errorText } from "@/lib/errors";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/**
 * Demo buttons sign in with the shared demo password. Shown in development; in a production build
 * only when NEXT_PUBLIC_DEMO_LOGINS=true (the hosted business demo). Never on the real launch.
 */
const SHOW_DEMO_LOGINS = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEMO_LOGINS === "true";
// Only present when the demo buttons are on, so a production build does not ship the shared password.
const DEMO_PASSWORD = SHOW_DEMO_LOGINS ? "Bolinao-Demo-2026" : "";
// Admin, super admin and LGU logins use their own password on a hosted demo (DEMO_STAFF_PASSWORD on
// the backend), so a production build never offers them a one-click sign-in with the shared one.
const STAFF_DEMO = process.env.NODE_ENV !== "production";
const DEMO = [
  { username: "driver01", label: "Driver (Ricardo)" },
  { username: "dispatcher", label: "Dispatcher" },
  ...(STAFF_DEMO ? [
    { username: "admin", label: "Admin" },
    { username: "superadmin", label: "Super admin" },
    { username: "lgu", label: "LGU viewer" },
  ] : []),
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
export function SignInForm({ clerkHref, initialLogin = "" }: { clerkHref?: string; initialLogin?: string } = {}) {
  const { signIn: signInWithUsername } = useSignInWithUsernamePassword(api.auth);
  const { signIn: signInWithEmail } = useSignInWithEmailPassword(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  const { signOut } = useAuthActions();
  const bot = useBotCheck("sign_in");
  const [login, setLogin] = useState(initialLogin);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(demo?: { username: string; password: string }) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const identifier = login.trim();
      await bot.pass(demo?.username ?? identifier);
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
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell layout="login">
      <AuthHeading title={clerkHref ? "Sign in to your existing account" : "Welcome back"}>Use your Kadao email or username and password.</AuthHeading>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <AuthField label="Email or username" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={login} onChange={(e) => setLogin(e.target.value)} />
        <AuthField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <BotCheck {...bot.widget} />
        {error ? <Alert>{error}</Alert> : null}
        <AuthButton type="submit" className="w-full" disabled={pending || !login.trim() || !password}>
          {pending ? "Signing in…" : "Sign in"}
        </AuthButton>
      </form>
      <p className="text-center text-sm text-muted">Forgot the password of a Kadao username? Write to <a className="font-semibold text-primary underline" href="mailto:support@kadao.app">support@kadao.app</a> and Kadao gives you a new one.</p>

      {SHOW_DEMO_LOGINS ? (
        <Collapsible className="border-t border-line pt-4">
          <CollapsibleTrigger className="block w-full text-left cursor-pointer text-center text-sm font-semibold text-muted">Demo accounts</CollapsibleTrigger>
          <CollapsibleContent><div className="mt-3 grid grid-cols-2 gap-2">
            {DEMO.map((d) => (
              <Button
                key={d.username}
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => void submit({ username: d.username, password: DEMO_PASSWORD })}
                className="md:min-h-11 hover:bg-primary-soft"
              >
                {d.label}
              </Button>
            ))}
          </div></CollapsibleContent>
        </Collapsible>
      ) : null}
      {clerkHref && <p className="text-center text-sm"><Link href={clerkHref} className="font-bold text-blue-800 underline">Back to tourist sign-in</Link></p>}
    </AuthShell>
  );
}
