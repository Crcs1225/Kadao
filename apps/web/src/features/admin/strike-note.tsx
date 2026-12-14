"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, field } from "@/components/ui/console-ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useAction } from "@/features/admin/use-action";
import { manilaDateTime } from "@/lib/format";

type PartnerId = Id<"resorts"> | Id<"restaurants"> | Id<"guides">;

/**
 * How often a partner cancelled or did not answer lately (lib/reliability.ts, the town's thresholds). Opens the list,
 * where an admin excuses a strike that had a good reason (decided 2026-12-11). Nothing when there were none.
 */
export function StrikeNote({ partner, partnerId, name }: { partner: { recentStrikes: number; strikesToReview: boolean; strikeDays: number }; partnerId: PartnerId; name: string }) {
  const count = partner.recentStrikes;
  if (count === 0) return null;
  return (
    <Dialog>
      <DialogTrigger className={`block text-left text-xs font-semibold underline ${partner.strikesToReview ? "text-danger" : "text-warning"}`}>
        {count} cancelled or unanswered in {partner.strikeDays} days{partner.strikesToReview ? " · review" : ""}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{name}: strikes</DialogTitle>
          <DialogDescription>
            Bookings let down lately. Excuse one with a good reason (a storm, an LGU closure): it stops counting, and the reason is logged.
          </DialogDescription>
        </DialogHeader>
        <StrikeList partnerId={partnerId} />
      </DialogContent>
    </Dialog>
  );
}

function StrikeList({ partnerId }: { partnerId: PartnerId }) {
  const data = useQuery(api.reliability.recent, { partnerId });
  if (data === undefined) return <p className="text-sm text-muted"><Spinner /> Loading…</p>;
  return (
    <>
    <p className="text-xs text-muted">Last {data.alertDays} days · {data.alertStrikes} alert the admins (town settings).</p>
    <ul className="space-y-3">
      {data.strikes.map((s) => (
        <li key={s._id} className="rounded-2xl border border-line p-3 text-sm">
          <p className="font-semibold text-ink">{s.what} · {s.booking}</p>
          <p className="text-xs text-muted">{manilaDateTime(s.at)}</p>
          {s.excused ? <p className="mt-1 text-xs text-success">Excused: {s.excused.reason}</p> : <ExcuseForm strikeId={s._id} />}
        </li>
      ))}
    </ul>
    </>
  );
}

function ExcuseForm({ strikeId }: { strikeId: Id<"partnerStrikes"> }) {
  const excuse = useMutation(api.reliability.excuse);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { error, pending, run } = useAction();
  const id = useId();
  if (!open) return <Button type="button" variant="outline" className="mt-2" onClick={() => setOpen(true)}>Excuse</Button>;
  return (
    <form className="mt-2 space-y-2" onSubmit={(event) => {
      event.preventDefault();
      if (!pending && reason.trim().length >= 3) void run(() => excuse({ strikeId, reason }));
    }}>
      <Label htmlFor={id} className="block text-sm font-semibold text-ink">Why it does not count</Label>
      <Input id={id} className={field} value={reason} maxLength={300} autoFocus onChange={(event) => setReason(event.target.value)} />
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || reason.trim().length < 3}>{pending ? <><Spinner />Saving…</> : "Excuse strike"}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Back</Button>
      </div>
    </form>
  );
}
