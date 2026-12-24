"use client";

import { api } from "@kadao/backend/api";
import { checkPassword, type PasswordCheck } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { Check, CheckCircle2, Circle, Eye, EyeOff } from "lucide-react";
import { useContext, useState } from "react";
import { useClerk } from "@clerk/nextjs";
import { ClerkSessionContext } from "./clerk-convex-provider";
import { DownloadMyData } from "./download-my-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "The current password is wrong.",
  PASSWORD_TOO_SHORT: "The new password is too short.",
  PASSWORD_TOO_LONG: "The new password is too long.",
  PASSWORD_HAS_SURROUNDING_WHITESPACE: "The new password cannot start or end with a space.",
  PASSWORD_TOO_COMMON: "The new password is too common. Choose another.",
  RATE_LIMITED: "Too many attempts. Wait a minute and try again.",
  NOT_LOGGED_IN: "Your session ended. Sign in again.",
};

/** Sign-in settings of the signed-in account. `section`: part of a page that has its own title (and its own "Your data"). */
export function AccountSettings({ section = false }: { section?: boolean }) {
  const Heading = section ? "h2" : "h1";
  const settings = useContext(ClerkSessionContext) ? <ClerkSettings Heading={Heading} /> : <LegacyAccountSettings Heading={Heading} />;
  return section ? settings : <div className="space-y-8">{settings}<div className="max-w-md"><DownloadMyData /></div></div>;
}

function ClerkSettings({ Heading }: { Heading: "h1" | "h2" }) {
  const { openUserProfile } = useClerk();
  return (
    <div className="max-w-md space-y-4">
      <Heading className="text-2xl font-extrabold tracking-tight text-ink">Sign-in and security</Heading>
      <Button type="button" className="rounded-input px-4 py-2" onClick={() => openUserProfile()}>
        Manage sign-in and security
      </Button>
    </div>
  );
}

function LegacyAccountSettings({ Heading }: { Heading: "h1" | "h2" }) {
  const changePassword = useMutation(api.auth.changePassword);
  const profile = useQuery(api.me.profile, {});
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [show, setShow] = useState(false);
  const check = checkPassword(next, { username: profile?.username, name: profile?.name });
  const matches = next === confirm;
  const requiredClasses = [
    { label: "An uppercase letter", ok: /\p{Lu}/u.test(next) },
    { label: "A lowercase letter", ok: /\p{Ll}/u.test(next) },
    { label: "A number", ok: /\p{Nd}/u.test(next) },
    { label: "A special character", ok: /[^\p{L}\p{N}\s]/u.test(next) },
  ];
  const ready = Boolean(current) && check.acceptable && requiredClasses.every((rule) => rule.ok) && matches && confirm.length > 0;

  async function submit() {
    if (pending) return;
    if (!ready) return;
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


  return (
    <div className="max-w-md space-y-5">
      <Heading className="text-2xl font-extrabold tracking-tight text-ink">Change password</Heading>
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
          <Input aria-label="Current password" type={show ? "text" : "password"} placeholder="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <Input aria-label="New password" type={show ? "text" : "password"} placeholder="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <Input aria-label="Repeat new password" type={show ? "text" : "password"} placeholder="Repeat new password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <button type="button" onClick={() => setShow((v) => !v)} className="flex items-center gap-1.5 text-sm font-semibold text-muted">
            {show ? <EyeOff size={16} /> : <Eye size={16} />} {show ? "Hide passwords" : "Show passwords"}
          </button>
          <Strength check={check} confirm={confirm} matches={matches} extraRules={requiredClasses} />
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" disabled={pending || !ready} className="h-12 w-full rounded-input">
            {pending ? "Saving…" : "Change password"}
          </Button>
        </form>
      )}
    </div>
  );
}

const BAR = ["bg-line", "bg-danger", "bg-warning", "bg-primary", "bg-success"] as const;
const TEXT = ["text-muted", "text-danger", "text-warning", "text-primary", "text-success"] as const;

/** Live strength meter and rule checklist (rules from @kadao/core, same as the mobile app). */
function Strength({ check, confirm, matches, extraRules }: { check: PasswordCheck; confirm: string; matches: boolean; extraRules: { label: string; ok: boolean }[] }) {
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-slate-50 p-4" aria-live="polite">
      <p className="text-sm font-bold text-ink">Password requirements</p>
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          {[1, 2, 3, 4].map((step) => (
            <div key={step} className={`h-1.5 flex-1 rounded-full ${check.score >= step ? BAR[check.score] : "bg-line"}`} />
          ))}
        </div>
        <span className={`w-14 text-right text-xs font-bold ${TEXT[check.score]}`}>{check.label}</span>
      </div>
      <ul className="space-y-1 text-xs">
        {check.rules.filter((rule) => rule.id !== "variety").map((r) => (
          <Rule key={r.id} ok={r.ok} label={r.label} optional={!r.required} />
        ))}
        {extraRules.map((rule) => <Rule key={rule.label} ok={rule.ok} label={rule.label} />)}
        {confirm.length > 0 ? <Rule ok={matches} label="Both passwords match" /> : null}
      </ul>
    </div>
  );
}

function Rule({ ok, label, optional }: { ok: boolean; label: string; optional?: boolean }) {
  return (
    <li className={`flex items-start gap-2 leading-5 ${ok ? "text-success" : optional ? "text-faint" : "text-muted"}`}>
      <span className="grid h-5 w-4 shrink-0 place-items-center" aria-hidden>{ok ? <Check size={14} /> : <Circle size={14} />}</span>
      <span className="min-w-0">{label}</span>
    </li>
  );
}
