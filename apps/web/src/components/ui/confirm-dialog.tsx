"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./alert-dialog";
import { btn } from "./button-styles";

export type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  /** null hides the cancel button (a notice with one "OK"). */
  cancelLabel?: string | null;
  /** Red confirm button for actions that cannot be undone. */
  danger?: boolean;
};

type Ask = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmContext = createContext<Ask | null>(null);

/**
 * App-styled replacement for `window.confirm` (shadcn/ui AlertDialog): works the same on phones, in in-app browsers that
 * block native dialogs, and with screen readers. `await confirm(...)` resolves true or false.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = useCallback<Ask>((options) => new Promise<boolean>((resolve) => {
    setRequest({ ...(typeof options === "string" ? { title: options } : options), resolve });
  }), []);
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {request ? <ConfirmDialog request={request} done={(ok) => { request.resolve(ok); setRequest(null); }} /> : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext);
  // Outside the provider (tests, isolated renders) fall back to the browser's dialog.
  return ask ?? (async (options) => window.confirm(typeof options === "string" ? options : options.title));
}

/** shadcn/ui AlertDialog: focus starts on the answer and goes back where it was. */
function ConfirmDialog({ request, done }: { request: ConfirmOptions; done: (ok: boolean) => void }) {
  const answered = useRef(false);
  const answer = (ok: boolean) => {
    if (answered.current) return;
    answered.current = true;
    done(ok);
  };
  return (
    <AlertDialog defaultOpen onOpenChange={(open) => { if (!open) answer(false); }}>
      <AlertDialogContent className="max-w-sm rounded-card sm:max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg font-bold">{request.title}</AlertDialogTitle>
          {request.body ? <AlertDialogDescription className="text-sm text-muted">{request.body}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          {request.cancelLabel === null ? null : <AlertDialogCancel className={btn.outline} onClick={() => answer(false)}>{request.cancelLabel ?? "Cancel"}</AlertDialogCancel>}
          <AlertDialogAction autoFocus className={request.danger ? btn.danger : btn.primary} onClick={() => answer(true)}>{request.confirmLabel ?? "Confirm"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
