"use client";

import { useClerk } from "@clerk/nextjs";
import { ClerkSessionContext } from "./clerk-convex-provider";
import { useAuthActions } from "@convex-dev/auth/react";
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Alert } from "@/components/ui/console-ui";
import { dialogActions } from "@/components/ui/dialog-styles";
import { leaveTo } from "@/lib/leave-to";
import { Button } from "@/components/ui/button";
import { Modal, type ModalHandle } from "@/components/ui/modal";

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

function SignOutDialog({ children, className, label, signOut, ...rest }: SignOutProps & { signOut: () => Promise<unknown> }) {
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={opener} type="button" className={className} aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}
      </button>
      <SignOutModal {...rest} open={open} signOut={signOut} onOpenChange={(next) => {
        setOpen(next);
        if (next) return;
        const button = opener.current;
        const menu = button?.closest("details");
        if (menu && !menu.open) menu.querySelector("summary")?.focus();
        else button?.focus();
      }} />
    </>
  );
}

type SignOutConfirmProps = Omit<SignOutProps, "children" | "className" | "label"> & { open: boolean; onOpenChange: (open: boolean) => void };

/**
 * The sign-out question on its own, opened by the caller: for a menu item (shadcn/ui DropdownMenu) whose menu closes,
 * and unmounts, before the question is answered. Render it outside the menu.
 */
export function SignOutConfirm(props: SignOutConfirmProps) {
  return useContext(ClerkSessionContext) ? <ClerkSignOutConfirm {...props} /> : <LegacySignOutConfirm {...props} />;
}

function ClerkSignOutConfirm(props: SignOutConfirmProps) {
  return <SignOutModal {...props} signOut={useClerkSignOut(props.returnTo)} />;
}

function LegacySignOutConfirm(props: SignOutConfirmProps) {
  const { signOut } = useAuthActions();
  return <SignOutModal {...props} signOut={signOut} />;
}

function SignOutModal({ open, onOpenChange, beforeSignOut, goesOffDuty, returnTo, signOut }: SignOutConfirmProps & { signOut: () => Promise<unknown> }) {
  const dialog = useRef<ModalHandle>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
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

  return open ? createPortal(<Modal title="" ref={dialog} labelledBy={titleId} className="max-w-sm" onClose={() => { setFailed(false); onOpenChange(false); }}
    onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id={titleId} className="text-lg font-bold">{action}?</h2>
    <p id={descriptionId} className="mt-2 text-sm text-muted">
      {goesOffDuty ? "You’ll go offline and stop receiving offers." : "You’ll need to sign in again to access your account."}
    </p>
    {failed ? <div className="mt-4"><Alert>Couldn’t sign out. Please try again.</Alert></div> : null}
    <div className={`mt-5 ${dialogActions}`}>
      <Button type="button" variant="outline" disabled={pending} onClick={() => dialog.current?.close()}>Cancel</Button>
      <Button type="button" variant="destructive" disabled={pending} onClick={() => void confirm()}>
        {pending ? "Signing out…" : action}
      </Button>
    </div>
  </Modal>, document.body) : null;
}
