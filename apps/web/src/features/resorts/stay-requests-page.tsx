"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { closedNote, countOf, dayRange } from "@kadao/core";
import { useAction, useMutation, usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { button, card, ErrorNote, LoadOlder, PageTitle } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";

import { selectedPhotos } from "./stay-photos";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loading } from "@/components/ui/loading";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ChatToggle } from "@/features/chat/chat-panel";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CheckInPassButton } from "@/features/check-in/check-in-pass";

export function StayRequestsPage() {
  const { results: rows, status, loadMore } = usePaginatedQuery(api.resorts.myStayPage, {}, { initialNumItems: 15 });
  return (
    <div>
      <PageTitle title="My stays" actions={<Link href="/dashboard/stays" className={button.outline}>Find a stay</Link>} />
      {status === "LoadingFirstPage" ? <Loading label="Loading stays…" /> : !rows.length ? <p>You haven&rsquo;t requested a stay yet.</p> : (
        <ul className="grid items-start gap-4 xl:grid-cols-2">
          {rows.map((stay) => <li key={stay._id} className={`${card} space-y-2`}>
            <Link href={`/dashboard/stays/${stay.resortId}`} className="text-lg font-extrabold underline">{stay.resortName}</Link>
            <p className="text-sm capitalize text-ink">{stay.completedAt !== null ? "completed" : stay.status} · {stay.roomName ?? "General inquiry"}</p>
            {stay.roomName && <p className="text-sm text-muted">{dayRange(stay.checkIn, stay.checkOut)}{stay.guests ? ` · ${countOf(stay.guests, "guest")}` : ""}</p>}
            {stay.stayPrice && <p className="text-sm font-bold">{pesoExact(stay.stayPrice.total)}</p>}
            {stay.closed ? <p className="rounded-input bg-warning-soft p-3 text-sm text-ink">{closedNote(stay.closed, stay.resortName)}{stay.closed.by === "partner" && stay.depositPaid ? " You get back everything you paid." : ""}</p> : null}
            {stay.answerBy ? <p className="text-sm text-muted">The place has until {manilaDateTime(stay.answerBy)} to answer.</p> : null}
            {stay.reply && <p className="text-sm">{stay.reply}</p>}
            {stay.reviewStatus && <p className="text-sm text-muted">Review {stay.reviewStatus === "pending" ? "awaiting moderation" : stay.reviewStatus}.</p>}
            {stay.depositDue && stay.stayQuote ? <Link href={`/dashboard/checkout/stay/${stay._id}`} className={button.primary}>Pay deposit {pesoExact(stay.stayQuote.dueNow)}</Link> : null}
            {stay.depositPaid && stay.status === "confirmed" && stay.completedAt === null ? <p className="text-sm text-success">Deposit paid. Pay the rest ({stay.stayQuote ? pesoExact(stay.stayQuote.dueAtCheckIn) : ""}) at check-in.</p> : null}
            {stay.status === "confirmed" && stay.completedAt === null && stay.roomName && (stay.depositPaid || !stay.stayQuote) && stay.checkOut >= manilaToday()
              ? <>{stay.checkedInAt !== null ? <p className="text-sm font-semibold text-success">Checked in. Show the same QR at check-out.</p> : null}<CheckInPassButton kind="stay" bookingId={stay._id} /></>
              : null}
            {stay.depositPaid ? <StayRefund stayId={stay._id} refund={stay.refund} canAsk={stay.status === "confirmed" && stay.completedAt === null && stay.checkOut >= manilaToday()} /> : null}
            {stay.canCancel && <CancelStay stayId={stay._id} confirmed={stay.status === "confirmed"} />}
            {stay.status !== "declined" && stay.status !== "cancelled" ? <ChatToggle thread={{ kind: "stay", id: stay._id }} label={`Message ${stay.resortName}`} /> : null}
            {stay.canReview && <StayReviewForm stayId={stay._id} />}
          </li>)}
        </ul>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(15)} label="Show older stays" />
    </div>
  );
}

type Refund = { status: "requested" | "approved" | "rejected"; reason: string; note: string | null; amount: number | null; at: number } | null;

/** Q22: a paid deposit comes back only if the Kadao admin approves the guest's request. */
function StayRefund({ stayId, refund, canAsk }: { stayId: Id<"resortBookings">; refund: Refund; canAsk: boolean }) {
  const request = useMutation(api.stayRefunds.request);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (refund?.status === "requested") return <p role="status" className="rounded-input bg-warning-soft p-3 text-sm text-ink">Refund requested. Kadao is checking with the place and will tell you the decision.</p>;
  if (refund?.status === "approved") return <p className="rounded-input bg-success-soft p-3 text-sm text-ink">Refund approved: {refund.amount !== null ? `${pesoExact(refund.amount)} went back to how you paid` : "your payment went back to how you paid"} and the stay is cancelled. {refund.note}</p>;
  return (
    <div className="space-y-2">
      {refund?.status === "rejected" ? <p className="rounded-input bg-cream p-3 text-sm text-ink">Refund not approved: {refund.note} The stay is still booked.</p> : null}
      {canAsk && refund?.status !== "rejected" ? (
        open ? (
          <form className="space-y-2 border-t border-line pt-3" onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true); setError("");
            try { await request({ resortBookingId: stayId, reason }); setOpen(false); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
          }}>
            <label className="block text-sm font-bold">Why do you need to cancel?
              <Textarea className={`min-h-11 rounded-2xl px-4 py-2`} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required />
            </label>
            <p className="text-xs text-muted">Kadao checks with the place before deciding. If approved, the stay is cancelled and all or part of what you paid goes back to how you paid, depending on what the place&apos;s policy allows.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" disabled={busy || reason.trim().length < 10}>{busy ? "Sending…" : "Ask for a refund"}</Button>
              <Button type="button" variant="outline" size="lg" disabled={busy} onClick={() => setOpen(false)}>Back</Button>
            </div>
            {error && <ErrorNote>{error}</ErrorNote>}
          </form>
        ) : <Button type="button" variant="outline" size="lg" onClick={() => setOpen(true)}>Cancel and ask for a refund</Button>
      ) : null}
    </div>
  );
}

function CancelStay({ stayId, confirmed }: { stayId: Id<"resortBookings">; confirmed: boolean }) {
  const cancel = useMutation(api.resorts.cancelStay);
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <>
    <Button type="button" variant="outline" size="lg" disabled={busy} onClick={async () => {
      if (!(await confirm({ title: confirmed ? "Cancel this stay with the property?" : "Withdraw this stay request?", confirmLabel: confirmed ? "Cancel stay" : "Withdraw request", cancelLabel: "Keep it", danger: true }))) return;
      setBusy(true);
      setError("");
      try {
        await cancel({ resortBookingId: stayId });
      } catch (failure) {
        setError(errorText(failure));
      } finally {
        setBusy(false);
      }
    }}>{confirmed ? "Cancel stay" : "Withdraw request"}</Button>
    {error && <ErrorNote>{error}</ErrorNote>}
  </>;
}

function StayReviewForm({ stayId }: { stayId: Id<"resortBookings"> }) {
  const send = useAction(api.resorts.submitStayReview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    setBusy(true);
    try {
      await send({ stayId, rating: Number(data.get("rating")), comment: String(data.get("comment") ?? ""),
        photos: await selectedPhotos((form.elements.namedItem("photos") as HTMLInputElement).files, 3) });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Collapsible className="border-t border-line pt-3">
      <CollapsibleTrigger className="block w-full text-left cursor-pointer font-bold">Write a review</CollapsibleTrigger>
      <CollapsibleContent><form className="mt-3 space-y-3" onSubmit={(event) => void submit(event)}>
        <p className="text-sm text-muted">Reviews go through moderation before publication. Critical feedback is welcome.</p>
        <label className="block text-sm font-bold">Rating<Select name="rating" required defaultValue=""><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue placeholder="Choose a rating" /></SelectTrigger><SelectContent>
          {[5, 4, 3, 2, 1].map((rating) => <SelectItem key={rating} value={String(rating)}>{rating} out of 5</SelectItem>)}
        </SelectContent></Select></label>
        <label className="block text-sm font-bold">Your review<Textarea name="comment" className={`min-h-11 rounded-2xl px-4 py-2`} rows={4} required maxLength={2_000} /></label>
        <label className="block text-sm font-bold">Photos (optional, up to 3, max 900 KB each)
          <input name="photos" className="block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp" multiple />
        </label>
        <Button type="submit" disabled={busy} size="lg">{busy ? "Submitting..." : "Submit review"}</Button>
        {error && <ErrorNote>{error}</ErrorNote>}
      </form></CollapsibleContent>
    </Collapsible>
  );
}
