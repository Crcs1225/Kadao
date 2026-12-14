"use client";

import { checkPassword } from "@kadao/core";
import { Check, Circle } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { AuthButton, AuthCodeInput, AuthField } from "@/components/ui/auth-controls";

export function useAuthAction() {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>, message: string) {
    if (running.current) return;
    running.current = true;
    setError("");
    setPending(true);
    try {
      await action();
    } catch {
      setError(message);
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return { run, pending, error, setError };
}

export function AuthError({ children }: { children: string }) {
  return children ? <p role="alert" className="rounded-input bg-danger-soft px-4 py-3 text-sm text-danger">{children}</p> : null;
}

export function PasswordFields({ password, confirm, setPassword, setConfirm, check }: {
  password: string; confirm: string; setPassword: (password: string) => void; setConfirm: (password: string) => void; check: ReturnType<typeof checkPassword>;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="space-y-4">
        <AuthField label="New password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <AuthField label="Confirm password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      <div className="space-y-3 rounded-input bg-primary-soft p-4">
        <p className="text-sm font-bold">Password requirements</p>
        <ul className="space-y-1.5 text-xs">
          {[...check.rules.filter((rule) => rule.required), { id: "match", label: "Both passwords match", ok: Boolean(confirm) && password === confirm }].map(({ id, label, ok }) => (
            <li key={id} className={`flex items-start gap-2 ${ok ? "text-green-800" : "text-muted"}`}>
              {ok ? <Check className="shrink-0" size={15} aria-hidden="true" /> : <Circle className="shrink-0" size={15} aria-hidden="true" />}
              <span><span className="sr-only">{ok ? "Met. " : "Required. "}</span>{label}</span>
            </li>
          ))}
        </ul>
        {check.label && <p className="text-xs font-semibold">Strength · {check.label}</p>}
        <div aria-hidden="true" className="grid grid-cols-4 gap-1">{[1, 2, 3, 4].map((level) => <span key={level} className={`h-1 rounded-full ${level <= check.score ? "bg-primary" : "bg-white"}`} />)}</div>
      </div>
    </div>
  );
}

export function VerificationForm({ pending, error, verify, resend, back }: {
  pending: boolean; error: string; verify: (code: string) => void; resend?: () => Promise<boolean>; back: () => void;
}) {
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(Boolean(resend));
  const [resent, setResent] = useState(false);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(false), 30_000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending && code.length === 6) verify(code);
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <AuthCodeInput value={code} onChange={setCode} disabled={pending} />
      <AuthError>{error}</AuthError>
      {resent && <p role="status" className="text-sm text-muted">A new code was requested.</p>}
      <AuthButton type="submit" className="w-full" disabled={pending || code.length !== 6}>{pending ? "Please wait…" : "Verify code"}</AuthButton>
      <div className="flex flex-wrap justify-between gap-3 text-sm font-semibold">
        <Button type="button" disabled={pending} variant="link" className="h-auto min-h-0 px-0 py-0 underline text-muted" onClick={back}>Start over</Button>
        {resend && <Button type="button" variant="link" className="h-auto min-h-0 p-0 font-normal text-blue-800 underline disabled:text-muted" disabled={pending || cooldown} onClick={async () => {
          setResent(false);
          if (await resend()) {
            setCode("");
            setCooldown(true);
            setResent(true);
          }
        }}>{cooldown ? "Resend available in 30 seconds" : "Resend code"}</Button>}
      </div>
    </form>
  );
}
