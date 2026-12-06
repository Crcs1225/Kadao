"use client";

import { useClerk } from "@clerk/nextjs";
import { ClerkSessionContext } from "./clerk-convex-provider";
import { useAuthActions } from "@convex-dev/auth/react";
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Alert, btn } from "@/components/ui/console-ui";
import { dialogActions, dialogContent } from "@/components/ui/dialog-styles";
import { leaveTo } from "@/lib/leave-to";

type SignOutProps = {
  children: ReactNode;
  className?: string;
  label?: string;
  beforeSignOut?: () => Promise<unknown>;
  goesOffDuty?: boolean;
  returnTo?: `/accept-invite?invite=${string}`;
};

export function SignOutButton(props: SignOutProps) {
  return useContext(ClerkSessionContext) ? <ClerkSignOut {...props} /> : <LegacySignOut {...props} />;
}

function useClerkSignOut(returnTo?: SignOutProps["returnTo"]) {
  const { signOut } = useClerk();
  return async () => {
    const response = await fetch("/auth/signout", { method: "POST" });
    if (!response.ok) throw new Error("Could not clear the previous session");
    await signOut(returnTo ? { redirectUrl: returnTo } : undefined);
  };
}

function ClerkSignOut(props: SignOutProps) {
  return <SignOutDialog {...props} signOut={useClerkSignOut(props.returnTo)} />;
}

function LegacySignOut(props: SignOutProps) {
  const { signOut } = useAuthActions();
  return <SignOutDialog {...props} signOut={signOut} />;
}

type WithSignOutProps = { children: (signOut: () => Promise<unknown>) => ReactNode };

/** Renders `children` with the sign-out for the current session (Clerk or legacy), e.g. after deleting the account. */
export function WithSignOut(props: WithSignOutProps) {
  return useContext(ClerkSessionContext) ? <ClerkWithSignOut {...props} /> : <LegacyWithSignOut {...props} />;
}

function ClerkWithSignOut({ children }: WithSignOutProps) {
  return <>{children(useClerkSignOut())}</>;
}

function LegacyWithSignOut({ children }: WithSignOutProps) {
  const { signOut } = useAuthActions();
  return <>{children(signOut)}</>;
}

function SignOutDialog({ children, className, label, beforeSignOut, goesOffDuty, returnTo, signOut }: SignOutProps & { signOut: () => Promise<unknown> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const action = goesOffDuty ? "Go off duty and sign out" : "Sign out";

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  async function confirm() {
    setFailed(false);
    setPending(true);
    try {
      await beforeSignOut?.();
      await signOut();
      leaveTo(returnTo ?? "/sign-in");
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <>
      <button ref={opener} type="button" className={className} aria-label={label} aria-haspopup="dialog" onClick={() => {
        setFailed(false);
        setOpen(true);
      }}>
        {children}
      </button>
      {open && createPortal(<dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
        className={`${dialogContent} max-w-sm`}
        onClose={() => {
          setOpen(false);
          const button = opener.current;
          const menu = button?.closest("details");
          if (menu && !menu.open) menu.querySelector("summary")?.focus();
          else button?.focus();
        }}
        onCancel={(event) => { if (pending) event.preventDefault(); }}>
        <h2 id={titleId} className="text-lg font-bold">{action}?</h2>
        <p id={descriptionId} className="mt-2 text-sm text-muted">
          {goesOffDuty ? "You’ll leave the driver queue and stop receiving offers." : "You’ll need to sign in again to access your account."}
        </p>
        {failed ? <div className="mt-4"><Alert>Couldn’t sign out. Please try again.</Alert></div> : null}
        <div className={`mt-5 ${dialogActions}`}>
          <button type="button" className={btn.outline} disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className={btn.danger} disabled={pending} onClick={() => void confirm()}>
            {pending ? "Signing out…" : action}
          </button>
        </div>
      </dialog>, document.body)}
    </>
  );
}
