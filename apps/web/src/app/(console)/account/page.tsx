"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";

const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "The current password is wrong.",
  PASSWORD_TOO_SHORT: "The new password is too short.",
  PASSWORD_TOO_LONG: "The new password is too long.",
  PASSWORD_HAS_SURROUNDING_WHITESPACE: "The new password cannot start or end with a space.",
  PASSWORD_TOO_COMMON: "The new password is too common. Choose another.",
  RATE_LIMITED: "Too many attempts. Wait a minute and try again.",
  NOT_LOGGED_IN: "Your session ended. Sign in again.",
};

/** Change password for the signed-in staff account. Other sessions are signed out. */
export default function AccountPage() {
  const changePassword = useMutation(api.auth.changePassword);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    if (pending) return;
    if (next !== confirm) return setError("The two new passwords do not match.");
    if (next === current) return setError("Choose a password different from the current one.");
    setError(null);
    setPending(true);
    try {
      const result = await changePassword({ currentPassword: current, newPassword: next, signOutOtherSessions: true });
      if (result.success) setDone(true);
      else setError(MESSAGES[result.userError.error] ?? "Could not change the password.");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setPending(false);
    }
  }

  const field = "h-12 w-full rounded-field bg-cream px-4 outline-none focus:ring-2 focus:ring-primary/20";

  return (
    <div className="max-w-md space-y-5">
      <h1 className="text-2xl font-extrabold tracking-tight text-ink">Change password</h1>
      {done ? (
        <div role="status" className="flex items-start gap-3 rounded-card border border-line bg-white p-5 shadow-soft">
          <CheckCircle2 className="text-success" />
          <div>
            <p className="font-bold text-ink">Password changed</p>
            <p className="text-sm text-muted">Other browsers and devices signed in to this account were signed out.</p>
          </div>
        </div>
      ) : (
        <form
          className="space-y-3 rounded-card border border-line bg-white p-5 shadow-soft"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <input className={field} type="password" placeholder="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <input className={field} type="password" placeholder="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <input className={field} type="password" placeholder="Repeat new password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={pending || !current || !next || !confirm} className="h-12 w-full rounded-input bg-primary font-bold text-white disabled:opacity-50">
            {pending ? "Saving…" : "Change password"}
          </button>
        </form>
      )}
    </div>
  );
}
