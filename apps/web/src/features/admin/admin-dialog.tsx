"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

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
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-card border border-line bg-white p-6 text-ink shadow-soft backdrop:bg-ink/45">
      <h2 id={titleId} className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </dialog>
  );
}
