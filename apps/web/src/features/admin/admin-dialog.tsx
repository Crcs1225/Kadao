"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { dialogContent } from "@/components/ui/dialog-styles";

export function AdminDialog({ title, pending, onClose, children }: {
  title: string;
  pending: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}
      className={`${dialogContent} max-w-2xl`}>
      <h2 id={titleId} className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </dialog>
  );
}
