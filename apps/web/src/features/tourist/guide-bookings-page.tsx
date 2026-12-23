"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Star, UserCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { closedNote } from "@kadao/core";
import { errorText } from "@/lib/errors";
import { manilaDateTime, pesoExact } from "@/lib/format";

import { ToursTabs } from "./tours-tabs";
import { button, card, ErrorNote, LoadOlder, PageTitle } from "./tourist-ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CheckInPassButton } from "@/features/check-in/check-in-pass";

type GuideBooking = NonNullable<ReturnType<typeof useQuery<typeof api.guides.myBookings>>>[number];

const STATUS: Record<GuideBooking["status"], { label: string; tone: string }> = {
  requested: { label: "Waiting for the guide", tone: "bg-warning-soft text-warning" },
  accepted: { label: "Confirmed", tone: "bg-success-soft text-success" },
  declined: { label: "Declined", tone: "bg-cream text-muted" },
  cancelled: { label: "Cancelled", tone: "bg-cream text-muted" },
  completed: { label: "Done", tone: "bg-primary-soft text-primary" },
};
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The tourist's guide requests and tours: cancel before the day, rate after it. */
export function GuideBookingsPage() {
  const [filter, setFilter] = useState<"all" | GuideBooking["status"]>("all");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.guides.touristHistory, { status: filter }, { initialNumItems: 12 });
  return (
    <div className="min-w-0">
      <PageTitle title="Tours" actions={
        <Link href="/guides#local-guides" className={button.primary}><UserCheck size={18} aria-hidden /> Find a guide</Link>
      }>
        Book a tricycle by the day on a suggested route, or a local guide. Pay your guide in cash on the day and Kadao&apos;s booking fee online.
      </PageTitle>
      <ToursTabs />
      <h2 className="mb-3 text-lg font-bold text-ink">Your guide tours</h2>
      <label className="mb-5 block w-fit">
        <span className="sr-only">Filter guide tours by status</span>
        <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          {Object.entries(STATUS).map(([value, info]) => <SelectItem key={value} value={value}>{info.label}</SelectItem>)}
        </SelectContent></Select>
      </label>
      {status === "LoadingFirstPage" ? (
        <Loading />
      ) : rows.length === 0 ? (
        <div className={`${card} text-center`}>
          <p className="font-semibold text-ink">{filter === "all" ? "No guide tours yet" : "No guide tours match this status"}</p>
          <p className="mt-1 text-sm text-muted">Pick a guide and an open day.</p>
        </div>
      ) : (
        <ul className="grid items-start gap-4 xl:grid-cols-2">
          {rows.map((b) => (
            <Row key={b._id} b={b} />
          ))}
        </ul>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(12)} label="Load older guide tours" />
    </div>
  );
}

function Row({ b }: { b: GuideBooking }) {
  const cancel = useMutation(api.guides.cancel);
  const review = useMutation(api.guides.review);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Accepted is not confirmed until Kadao's fee is paid.
  const s = b.feeDue ? { label: "Fee to pay", tone: "bg-warning-soft text-warning" } : STATUS[b.status];
  const canCancel = b.canCancel;
  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn()
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setBusy(false));
  };
  return (
    <li id={b._id} className={`${card} min-w-0 scroll-mt-24 break-words`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-lg font-bold text-ink">{b.guideName}</p>
          <p className="text-sm text-muted">
            {dayLabel(b.date)} · {b.startTime} · {b.groupSize} pax
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${s.tone}`}>{s.label}</span>
      </div>
      <div className="mt-3 rounded-2xl bg-cream p-3 text-sm">
        {b.quote.lines.map((l) => (
          <p key={l.label} className="flex justify-between"><span className="text-muted">{l.label}</span><span className="font-semibold text-ink">{pesoExact(l.amount)}</span></p>
        ))}
        <p className="mt-1 flex justify-between border-t border-line pt-1 font-bold text-ink"><span>Total · cash to the guide</span><span>{pesoExact(b.quote.total)}</span></p>
      </div>
      {b.closed ? <p className="mt-3 rounded-2xl bg-warning-soft p-3 text-sm text-ink">{closedNote(b.closed, b.guideName)}</p> : null}
      {b.answerBy ? <p className="mt-3 text-sm text-muted">The guide has until {manilaDateTime(b.answerBy)} to answer.</p> : null}
      {b.itinerary ? (
        <p className="mt-3 rounded-2xl bg-primary-soft p-3 text-sm text-ink">
          <span className="block text-xs font-bold uppercase tracking-widest text-primary">Plan from your guide</span>
          {b.itinerary}
        </p>
      ) : null}
      {b.feeDue && b.payBy ? (
        <div className="mt-3 rounded-2xl bg-warning-soft p-3 text-sm text-ink">
          <p>Pay Kadao&apos;s {pesoExact(b.fee)} booking fee by {manilaDateTime(b.payBy)} to confirm this tour, or it is cancelled.</p>
          <Link href={`/dashboard/checkout/guide/${b._id}`} className={`${button.primary} mt-3`}>Pay {pesoExact(b.fee)} fee</Link>
        </div>
      ) : b.feePaid && b.status === "accepted" ? <p className="mt-3 text-sm text-muted">Kadao&apos;s {pesoExact(b.fee)} booking fee is paid. The tour is confirmed.</p> : null}
      {b.status === "accepted" && !b.feeDue ? <CheckInPassButton kind="tour" bookingId={b._id} className="mt-4" /> : null}
      {error ? <div className="mt-3"><ErrorNote>{error}</ErrorNote></div> : null}
      {canCancel && b.checkedInAt === null ? (
        <Button type="button" disabled={busy} onClick={() => act(() => cancel({ guideBookingId: b._id as Id<"guideBookings"> }))} variant="outline" size="lg" className="mt-4">
          {busy ? "Cancelling…" : b.status === "accepted" ? "Cancel tour" : "Withdraw request"}
        </Button>
      ) : null}
      {b.status === "completed" ? (
        <Link href={`/dashboard/guides/${b._id}/receipt`} className={`${button.outline} mt-4`}>View tour receipt</Link>
      ) : null}
      {b.status === "completed" ? (
        b.myRating !== null ? (
          <p className="mt-4 text-sm text-muted">You rated this tour {"★".repeat(b.myRating)}</p>
        ) : (
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            <p className="font-semibold text-ink">How was your tour with {b.guideName.split(" ")[0]}?</p>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={n === rating} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)} className="flex size-11 items-center justify-center">
                  <Star size={28} className={n <= rating ? "fill-star text-star" : "text-star"} aria-hidden />
                </button>
              ))}
            </div>
            <Textarea value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Anything to add? (optional)" className={`min-h-11 rounded-2xl px-4 min-h-20 py-2`} aria-label="Comment" />
            <Button type="button" disabled={rating === 0 || busy} onClick={() => act(() => review({ guideBookingId: b._id as Id<"guideBookings">, rating, comment }))} size="lg">
              Send rating
            </Button>
          </div>
        )
      ) : null}
    </li>
  );
}
