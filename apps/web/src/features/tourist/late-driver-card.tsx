"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation } from "convex/react";
import { Clock } from "lucide-react";
import { useState } from "react";

import { errorText } from "@/lib/errors";
import { useNow } from "@/lib/use-now";

import { card, ErrorNote } from "./tourist-ui";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";

const timeLabel = (at: number) => new Date(at).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });

/**
 * P1-10: the assigned driver has not arrived by the expected time plus grace. Before that time the
 * tourist sees until when to wait; after it, they choose: another driver (the fee stays paid) or cancel
 * (the fee goes back to how it was paid). Nothing happens on its own: the driver may be just around the corner.
 */
export function LateDriverCard({ bookingId, lateAt, arrived }: { bookingId: Id<"bookings">; lateAt: number; /** The driver says they are there: no hint about waiting, but the choice stays once it is late, in case they are not. */ arrived: boolean }) {
  const now = useNow(10_000);
  const giveUp = useMutation(api.bookings.giveUpOnDriver);
  const confirm = useConfirm();
  const [busy, setBusy] = useState<"rebook" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (now < lateAt) {
    if (arrived) return null;
    return <p className="flex items-center gap-2 text-sm text-muted"><Clock size={16} aria-hidden /> Driver not here by {timeLabel(lateAt)}? You can then ask for another driver.</p>;
  }

  async function choose(action: "rebook" | "cancel") {
    if (action === "cancel" && !(await confirm({ title: "Cancel this ride?", body: "What you paid goes back to how you paid it.", confirmLabel: "Cancel ride", cancelLabel: "Keep waiting", danger: true }))) return;
    setBusy(action);
    setError(null);
    try {
      const r = await giveUp({ bookingId, action });
      setDone(action === "rebook" ? "We are finding you another driver." : `Cancelled. ${r.message || "Nothing was paid online."}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={`${card} border-2 border-warning`} aria-labelledby="late-driver">
      <h2 id="late-driver" className="text-lg font-bold text-ink">Your driver has not arrived</h2>
      <p className="mt-1 text-sm text-muted">They were expected by {timeLabel(lateAt)}. Check the map first: if they are close, you can keep waiting.</p>
      {error ? <div className="mt-3"><ErrorNote>{error}</ErrorNote></div> : null}
      {done ? <p role="status" className="mt-3 font-semibold text-success">{done}</p> : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Button type="button" disabled={busy !== null} onClick={() => void choose("rebook")} size="lg">
            {busy === "rebook" ? "Finding…" : "Find another driver"}
          </Button>
          <Button type="button" disabled={busy !== null} onClick={() => void choose("cancel")} variant="outline" size="lg">
            {busy === "cancel" ? "Cancelling…" : "Cancel and get a refund"}
          </Button>
        </div>
      )}
    </section>
  );
}
