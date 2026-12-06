"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { btn } from "./button-styles";
import { dialogActions, dialogContent } from "./dialog-styles";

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
 * App-styled replacement for `window.confirm`: works the same on phones, in in-app browsers that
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

function ConfirmDialog({ request, done }: { request: ConfirmOptions; done: (ok: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const answered = useRef(false);
  const titleId = useId();
  const bodyId = useId();
  const returnFocus = useRef<Element | null>(null);

  useEffect(() => {
    returnFocus.current = document.activeElement;
    dialog.current?.showModal();
  }, []);

  const answer = (ok: boolean) => {
    if (answered.current) return;
    answered.current = true;
    dialog.current?.close();
    if (returnFocus.current instanceof HTMLElement) returnFocus.current.focus();
    done(ok);
  };

  return (
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={request.body ? bodyId : undefined} className={`${dialogContent} max-w-sm`}
      onCancel={(event) => { event.preventDefault(); answer(false); }}
      onClick={(event) => { if (event.target === event.currentTarget) answer(false); }}>
      <h2 id={titleId} className="text-lg font-bold">{request.title}</h2>
      {request.body ? <div id={bodyId} className="mt-2 text-sm text-muted">{request.body}</div> : null}
      <div className={`mt-5 ${dialogActions}`}>
        {request.cancelLabel === null ? null : <button type="button" className={btn.outline} onClick={() => answer(false)}>{request.cancelLabel ?? "Cancel"}</button>}
        <button type="button" autoFocus className={request.danger ? btn.danger : btn.primary} onClick={() => answer(true)}>{request.confirmLabel ?? "Confirm"}</button>
      </div>
    </dialog>
  );
}
