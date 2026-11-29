"use client";

import {
  useSignInWithUsernamePassword,
  type SignInWithUsernamePasswordResult,
} from "@convex-dev/auth/methods/username-password/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Demo buttons sign in with the shared demo password. Shown in development; in a production build
 * only when NEXT_PUBLIC_DEMO_LOGINS=true (the hosted business demo). Never on the real launch.
 */
const SHOW_DEMO_LOGINS = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEMO_LOGINS === "true";
// Only present when the demo buttons are on, so a production build does not ship the shared password.
const DEMO_PASSWORD = SHOW_DEMO_LOGINS ? "Bolinao-Demo-2026" : "";
const DEMO = [
  { username: "dispatcher", label: "TODA dispatcher" },
  { username: "admin", label: "Admin" },
  { username: "lgu", label: "LGU viewer" },
  { username: "resort", label: "Resort owner" },
];

type Failure = Extract<SignInWithUsernamePasswordResult, { status: "error" }>["userError"];

function describe(e: Failure): string {
  switch (e.error) {
    case "INVALID_CREDENTIALS":
      return "Wrong username or password.";
    case "USER_NOT_FOUND":
      return SHOW_DEMO_LOGINS ? "No account with that username. Demo accounts: run `npx convex run seed:demoAccounts`." : "Wrong username or password.";
    case "RATE_LIMITED":
      return `Too many attempts. Try again in ${Math.ceil(e.retryAfterMs / 1000)} s.`;
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Wrong username or password.";
    case "OTHER_ERROR":
      return "Could not reach the server.";
    default:
      e satisfies never;
      return "Sign-in failed.";
  }
}

/** Staff sign-in (username and password). */
export function SignInForm() {
  const { signIn, pending } = useSignInWithUsernamePassword(api.auth);
  const ensureProfile = useMutation(api.me.ensureProfile);
  const router = useRouter();
  const { signOut } = useAuthActions();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(creds = { username: username.trim(), password }) {
    setError(null);
    const r = await signIn(creds);
    if (r.status !== "complete") return setError(describe(r.userError));
    try {
      await ensureProfile({});
    } catch {
      // Do not leave a half-signed-in session behind.
      await signOut().catch(() => undefined);
      return setError("This account has no console profile.");
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center p-6">
      <div className="flex h-14 w-14 items-center justify-center rounded-[20px] bg-gradient-to-br from-primary to-accent">
        <MapPin className="text-white" size={28} />
      </div>
      <p className="mt-6 text-sm font-medium text-muted">Kadao</p>
      <h1 className="text-3xl font-extrabold tracking-tight text-ink">Console sign in</h1>

      <form
        className="mt-8 space-y-3 rounded-card border border-line bg-white p-5 shadow-soft"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          className="h-14 w-full rounded-field bg-cream px-4 text-base outline-none focus:ring-2 focus:ring-primary/20"
          placeholder="Username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          className="h-14 w-full rounded-field bg-cream px-4 text-base outline-none focus:ring-2 focus:ring-primary/20"
          placeholder="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button
          type="submit"
          disabled={pending || !username.trim() || !password}
          className="h-14 w-full rounded-input bg-primary font-bold text-white shadow-cta transition active:scale-[0.98] disabled:opacity-50"
        >
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>

      {SHOW_DEMO_LOGINS ? (
        <>
          <p className="mt-8 text-[10px] font-bold uppercase tracking-wider text-muted">Demo accounts</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button
                key={d.username}
                onClick={() => void submit({ username: d.username, password: DEMO_PASSWORD })}
                className="min-h-10 rounded-full border border-line bg-white px-4 text-sm font-semibold text-muted hover:bg-primary-soft"
              >
                {d.label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-faint">Demo only. Tourists and drivers use the mobile app.</p>
        </>
      ) : null}
    </main>
  );
}
