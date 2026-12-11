"use client";

import type { ReactNode } from "react";

import { Modal } from "@/components/ui/modal";

/** An admin form in a shadcn/ui Dialog, shown while it is mounted. Escape closes it unless it is saving. */
export function AdminDialog({ title, pending, onClose, children }: {
  title: string;
  pending: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal defaultOpen title={title} onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }} className="max-w-2xl">
      {children}
    </Modal>
  );
}
