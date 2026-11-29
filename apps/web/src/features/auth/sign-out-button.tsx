"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { useId, useRef, useState, type ReactNode } from "react";

import { Alert, btn } from "@/components/ui/console-ui";
import { leaveTo } from "@/lib/leave-to";

export function SignOutButton({ children, className, label, beforeSignOut, goesOffDuty }: {
  children: ReactNode;
  className?: string;
  label?: string;
  beforeSignOut?: () => Promise<unknown>;
  goesOffDuty?: boolean;
}) {
  const { signOut } = useAuthActions();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const action = goesOffDuty ? "Go off duty and sign out" : "Sign out";

  async function confirm() {
    setFailed(false);
    setPending(true);
    try {
      await beforeSignOut?.();
      await signOut();
      leaveTo("/sign-in");
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className={className} aria-label={label} aria-haspopup="dialog" onClick={() => {
        setFailed(false);
        dialog.current?.showModal();
      }}>
        {children}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-card border border-line bg-white p-6 text-ink shadow-soft backdrop:bg-ink/45"
        onCancel={(event) => { if (pending) event.preventDefault(); }}>
        <h2 id={titleId} className="text-lg font-bold">{action}?</h2>
        <p id={descriptionId} className="mt-2 text-sm text-muted">
          {goesOffDuty ? "You’ll leave the driver queue and stop receiving offers." : "You’ll need to sign in again to access your account."}
        </p>
        {failed ? <div className="mt-4"><Alert>Couldn’t sign out. Please try again.</Alert></div> : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.outline} disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className={btn.danger} disabled={pending} onClick={() => void confirm()}>
            {pending ? "Signing out…" : action}
          </button>
        </div>
      </dialog>
    </>
  );
}
