"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { clockLabel, dayRange, dayText, formatPeso, parseOptionalPesos } from "@kadao/core";
import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { MessageSquare, Phone } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { Alert, Pill } from "@/components/ui/console-ui";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { manilaDateTime } from "@/lib/format";

import { AdminDialog } from "./admin-dialog";
import { AdminLoadMore } from "./admin-pagination";
import { useAction } from "./use-action";

type Inquiry = FunctionReturnType<typeof api.listingInquiries.list>["page"][number];
type Status = Inquiry["status"];

const TABS: { id: Status; label: string }[] = [
  { id: "new", label: "New" }, { id: "sent", label: "Sent to business" }, { id: "booked", label: "Booked" },
  { id: "no_booking", label: "Didn't book" }, { id: "spam", label: "Spam" },
];
const SENT_BY = { email: "Kadao emailed it", summary: "In the end-of-day email", admin: "Passed on by an admin" } as const;
const TITLE: Record<Status, string> = { new: "Back to new", sent: "Mark sent", booked: "They booked", no_booking: "Didn't book", spam: "Mark as spam" };

/**
 * Inquiries for free listings (G-02, decided 2026-12-14). Kadao emails the business when it has an email and the budget
 * allows; the rest wait here to be passed on by hand. Admins then record whether the guest booked.
 */
export function ListingInquiriesPanel() {
  const [tab, setTab] = useState<Status>("new");
  const { results: rows, status, loadMore } = usePaginatedQuery(api.listingInquiries.list, { status: tab }, { initialNumItems: 10 });
  const [open, setOpen] = useState<{ inquiry: Inquiry; next: Status } | null>(null);
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-muted">Tourists ask Kadao to contact a resort or restaurant that is not a partner yet, or to find them a ride with a free-listed driver. For a ride, call the driver, then call or text the tourist with the answer and the price. Other new ones could not be emailed (no business email, or the email limit was reached): call or message the business, then mark it sent. Later, ask the business whether the guest booked.</p>
      <Choices value={tab} aria-label="Show inquiries" className="flex flex-wrap gap-2">
        {TABS.map((t) => <Choice key={t.id} value={t.id} onClick={() => setTab(t.id)}>{t.label}</Choice>)}
      </Choices>
      {!rows.length ? <p className="rounded-[2rem] bg-white p-8 text-sm text-muted">{status === "LoadingFirstPage" ? "Loading inquiries…" : tab === "new" ? "No inquiries to pass on." : "None yet."}</p> : null}
      <ul className="space-y-4">
        {rows.map((inquiry) => <InquiryCard key={inquiry._id} inquiry={inquiry} onSet={(next) => setOpen({ inquiry, next })} />)}
      </ul>
      <AdminLoadMore status={status} loadMore={loadMore} label="inquiries" />
      {open ? <UpdateDialog {...open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

const KIND = { resort: "Stay", restaurant: "Restaurant", driver: "Ride" } as const;

function when(i: Inquiry) {
  if (i.kind === "resort") return i.dateFrom && i.dateTo ? dayRange(i.dateFrom, i.dateTo) : "Dates not set";
  return i.dateFrom ? `${dayText(i.dateFrom)}${i.time ? ` at ${clockLabel(i.time)}` : ""}` : "Date not set";
}

function InquiryCard({ inquiry: i, onSet }: { inquiry: Inquiry; onSet: (next: Status) => void }) {
  return (
    <li className="rounded-[2rem] border border-line bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-lg font-bold text-ink">{i.listingName} <Pill tone="primary">{KIND[i.kind]}</Pill></p>
          <p className="text-sm font-semibold text-ink">{i.name} · {i.guests} {i.kind === "driver" ? (i.guests === 1 ? "passenger" : "passengers") : i.guests === 1 ? "guest" : "guests"} · {when(i)}</p>
          <p className="text-sm text-muted">Sent {manilaDateTime(i.at)}{i.source ? ` · from ${i.source}${i.medium ? ` / ${i.medium}` : ""}` : ""}{i.inSummary ? " · waiting for the end-of-day email" : ""}</p>
          {i.sentBy ? <p className="text-sm text-muted">{SENT_BY[i.sentBy]}</p> : null}
          {i.touristSaid ? <p className={`text-sm font-semibold ${i.touristSaid === "stayed" ? "text-success" : "text-muted"}`}>Tourist said: {i.touristSaid === "stayed" ? "they went" : "they did not go"}{i.status === "booked" && !i.handledBy ? " · not confirmed yet: set the status to confirm" : ""}</p> : null}
          {i.status === "booked" && (i.nights || i.amount) ? (
            <p className="mt-1 text-sm font-semibold text-success">{i.nights ? `${i.nights} ${i.nights === 1 ? "night" : "nights"}` : ""}{i.nights && i.amount ? " · " : ""}{i.amount ? formatPeso(i.amount) : ""}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
            <a href={`tel:${i.mobile}`} className="inline-flex min-h-9 items-center gap-1 text-primary"><Phone size={14} aria-hidden />{i.mobile}</a>
            <a href={`sms:${i.mobile}`} className="inline-flex min-h-9 items-center gap-1 text-primary"><MessageSquare size={14} aria-hidden />Text</a>
            {i.driverPhone ? <a href={`tel:${i.driverPhone}`} className="inline-flex min-h-9 items-center gap-1 text-primary"><Phone size={14} aria-hidden />Driver: {i.driverPhone}</a> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {i.status === "new" ? <Button type="button" onClick={() => onSet("sent")}>Mark sent</Button> : null}
          {i.status === "new" || i.status === "sent" ? (
            <>
              <Button type="button" variant="outline" onClick={() => onSet("booked")}>Booked</Button>
              <Button type="button" variant="outline" onClick={() => onSet("no_booking")}>Didn&apos;t book</Button>
              <Button type="button" variant="ghost" onClick={() => onSet("spam")}>Spam</Button>
            </>
          ) : <Button type="button" variant="outline" onClick={() => onSet(i.sentBy ? "sent" : "new")}>Reopen</Button>}
        </div>
      </div>
      {i.message ? <p className="mt-4 whitespace-pre-line border-t border-line pt-4 text-sm text-ink">{i.message}</p> : null}
      {i.note ? <p className="mt-3 rounded-2xl bg-cream p-3 text-sm text-ink"><b>Note:</b> {i.note}{i.handledByName ? <span className="text-muted"> · {i.handledByName}{i.handledAt ? `, ${manilaDateTime(i.handledAt)}` : ""}</span> : null}</p> : null}
    </li>
  );
}

function UpdateDialog({ inquiry, next, onClose }: { inquiry: Inquiry; next: Status; onClose: () => void }) {
  const update = useMutation(api.listingInquiries.update);
  const { error, pending, run } = useAction();
  const [note, setNote] = useState(inquiry.note ?? "");
  const [nights, setNights] = useState(inquiry.nights ? String(inquiry.nights) : "");
  const [amount, setAmount] = useState(inquiry.amount ? String(inquiry.amount / 100) : "");
  const amountValue = parseOptionalPesos(amount);
  const nightsValue = nights.trim() ? Number(nights) : null;
  const invalid = next === "booked" && (amountValue === undefined || (nightsValue !== null && (!Number.isInteger(nightsValue) || nightsValue < 1 || nightsValue > 365)));
  return (
    <AdminDialog title={`${TITLE[next]}: ${inquiry.name}`} pending={pending} onClose={onClose}>
      <div className="space-y-4">
        {next === "sent" ? (
          <p className="text-sm text-ink">{inquiry.kind === "driver" ? <>Call {inquiry.listingName}, tell the tourist the answer and the price, then save.</> : <>Pass the guest&apos;s name, number and dates to {inquiry.listingName} (call, text or their page), then save.</>}</p>
        ) : next === "booked" ? (
          <p className="text-sm text-ink">Ask {inquiry.listingName} what the guest booked.{inquiry.kind === "driver" ? "" : " It counts in the traffic Kadao sends them."}</p>
        ) : next === "spam" ? (
          <p className="text-sm text-ink">Later inquiries from {inquiry.mobile} go straight to Spam: no emails, no notices.</p>
        ) : null}
        {next === "booked" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold text-ink">
              {inquiry.kind === "resort" ? "Nights" : inquiry.kind === "driver" ? "Rides" : "Visits"} <span className="font-normal text-muted">(optional)</span>
              <Input type="number" min={1} max={365} value={nights} onChange={(e) => setNights(e.target.value)} />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-ink">
              Amount in pesos <span className="font-normal text-muted">(optional)</span>
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="3500" />
            </label>
          </div>
        ) : null}
        <label className="grid gap-1 text-sm font-semibold text-ink">
          Note <span className="font-normal text-muted">(optional)</span>
          <Textarea className="h-24 py-2" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who you spoke to, what they said…" />
        </label>
        {invalid ? <Alert>Check the nights (1 to 365) and the amount (pesos, up to 2 decimals).</Alert> : null}
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={pending || invalid} onClick={() => void run(async () => {
            await update({
              inquiryId: inquiry._id as Id<"listingInquiries">, status: next, note,
              ...(next === "booked" ? { nights: nightsValue, amount: amountValue ?? null } : {}),
            });
            onClose();
          })}>{pending ? "Saving…" : "Save"}</Button>
        </div>
      </div>
    </AdminDialog>
  );
}
