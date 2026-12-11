"use client";

import { useId, useState } from "react";

import { Alert, btn, field } from "@/components/ui/console-ui";
import { useAction } from "@/features/admin/use-action";
import { Spinner } from "@/components/ui/spinner";
import { Label } from "@/components/ui/label";

/** A partner cancels something they accepted: the reason is required because the customer reads it. */
export function CancelWithReason({ label, confirmLabel, note, onCancel }: { label: string; confirmLabel: string; note: string; onCancel: (reason: string) => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { error, pending, run } = useAction();
  const id = useId();
  if (!open) return <button type="button" className={btn.outline} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <form className="w-full min-w-56 space-y-2 whitespace-normal" onSubmit={(event) => {
      event.preventDefault();
      if (!pending && reason.trim().length >= 3) void run(() => onCancel(reason));
    }}>
      <Label htmlFor={id} className="block text-sm font-semibold text-ink">Why you cancel (the customer reads this)</Label>
      <input id={id} className={field} value={reason} maxLength={300} autoFocus onChange={(event) => setReason(event.target.value)} />
      <p className="text-xs font-normal text-muted">{note}</p>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={btn.danger} disabled={pending || reason.trim().length < 3}>{pending ? <><Spinner />Cancelling…</> : confirmLabel}</button>
        <button type="button" className={btn.outline} disabled={pending} onClick={() => setOpen(false)}>Back</button>
      </div>
    </form>
  );
}
