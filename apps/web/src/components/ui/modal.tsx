"use client";

import { useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from "react";

import { cn } from "@/lib/cn";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

/** What a button elsewhere on the page uses to open or close the dialog. */
export type ModalHandle = { showModal: () => void; close: () => void; readonly open: boolean };

/**
 * A shadcn/ui Dialog that keeps its form when it closes and can be opened from anywhere through `ref`
 * (`ref.current?.showModal()`), or shown at once with `defaultOpen`. Escape closes it unless `onCancel` prevents it;
 * a click outside closes it only with `closeOnOutside`, so a half-filled form is not lost by accident.
 */
export function Modal({ ref, title, description, labelledBy, defaultOpen = false, closeOnOutside = false, onClose, onCancel, className, children }: {
  ref?: Ref<ModalHandle>;
  /** Its name: shown as the heading, or read by screen readers only when the content has its own heading (`labelledBy`). */
  title: string;
  description?: string;
  /** The id of the heading inside the content, when it has one. */
  labelledBy?: string;
  defaultOpen?: boolean;
  closeOnOutside?: boolean;
  onClose?: () => void;
  /** Escape or a click outside; call preventDefault() to keep it open (while saving). */
  onCancel?: (event: { preventDefault: () => void }) => void;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) onClose?.();
  };
  // Next.js keeps a page you left, hidden: a dialog left open there must not stay over the next page. A `defaultOpen` one
  // is still mounted by its parent, so it comes back with the page; staying closed would leave its button dead.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- undoes the cleanup below when the hidden page is shown again
    if (defaultOpen) setOpen(true);
    return () => setOpen(false);
  }, [defaultOpen]);
  useImperativeHandle(ref, () => ({ showModal: () => setOpen(true), close: () => change(false), open }));
  // Wider dialogs: Kadao passes max-w-*; shadcn's own width applies from `sm`, so mirror it there.
  const widths = (className ?? "").split(/\s+/).filter((c) => /^max-w-/.test(c)).map((c) => `sm:${c}`);
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        showCloseButton={false}
        // Only when set: an undefined one would take away the name Radix gives it from the title.
        {...(labelledBy ? { "aria-labelledby": labelledBy } : {})}
        onEscapeKeyDown={(event) => onCancel?.(event)}
        onInteractOutside={(event) => (closeOnOutside ? onCancel?.(event) : event.preventDefault())}
        className={cn("block max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto overscroll-contain rounded-card p-4 [overflow-wrap:anywhere] sm:p-6", className, widths)}
      >
        <DialogTitle className={labelledBy ? "sr-only" : "mb-4 text-lg font-bold"}>{title}</DialogTitle>
        {description ? <DialogDescription className="sr-only">{description}</DialogDescription> : null}
        {children}
      </DialogContent>
    </Dialog>
  );
}
