"use client";

import { StayCheck } from "./stay-check";
import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { noticeTopic, type NoticeTopic } from "@kadao/core";
import { BedDouble, Bell, CalendarCheck, Car, Compass, FileCheck, MessageCircle, ShieldCheck, Tag, UtensilsCrossed, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Alert, Pill } from "@/components/ui/console-ui";
import { manilaDateTime } from "@/lib/format";

import { AlertSettings } from "@/features/updates/alert-settings";

import { LoadOlder, PageTitle } from "./tourist-ui";
import { Loading } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

type Category = "booking" | "promotion" | "system";
const ICON: Record<NoticeTopic, LucideIcon> = {
  promotion: Tag, chat: MessageCircle, safety: ShieldCheck, money: Wallet, papers: FileCheck, food: UtensilsCrossed,
  ride: Car, tour: Compass, stay: BedDouble, booking: CalendarCheck, other: Bell,
};

/** Notifications list. Partners and staff use it too (`bookingLinks` off: ride pages are the tourist's); `heading` off when the page has its own. */
export function TouristUpdatesPage({ bookingLinks = true, heading = true }: { bookingLinks?: boolean; heading?: boolean } = {}) {
  const [type, setType] = useState<Category | "all">("all");
  const { results, status, loadMore } = usePaginatedQuery(api.notifications.page, { unreadOnly: false, type: type === "all" ? undefined : type }, { initialNumItems: 20 });
  const unread = useQuery(api.notifications.unreadCount, {});
  const markAllRead = useMutation(api.notifications.markAllRead);
  const started = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void markAllRead({}).catch(() => setFailed(true));
  }, [markAllRead]);

  async function retryMarkRead() {
    setPending(true);
    setFailed(false);
    try { await markAllRead({}); } catch { setFailed(true); } finally { setPending(false); }
  }

  return (
    <div className="min-w-0 space-y-5">
      {heading ? <PageTitle title="Updates" actions={unread || failed ? (
        <Button type="button" variant="outline" disabled={pending} onClick={() => void retryMarkRead()}>
          {pending ? "Marking…" : "Mark all read"}
        </Button>
      ) : null}>
        Booking activity, promotions, and safety notices.
      </PageTitle> : null}
      <AlertSettings browserAlerts={!bookingLinks} />
      <label className="block w-fit">
        <span className="sr-only">Filter updates by category</span>
        <Select value={type} onValueChange={(v) => setType(v as typeof type)}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="all">All updates</SelectItem>
          <SelectItem value="booking">Bookings</SelectItem>
          <SelectItem value="promotion">Promotions</SelectItem>
          <SelectItem value="system">System and safety</SelectItem>
        </SelectContent></Select>
      </label>
      {failed ? <Alert>Couldn’t mark updates as read. Try again.</Alert> : null}
      {status === "LoadingFirstPage" ? <Loading label="Loading updates…" /> : (
        <Card className="divide-y divide-line overflow-hidden">
          {results.length ? (
            <ul className="divide-y divide-line">
              {results.map((notice) => {
                const Icon = ICON[noticeTopic(notice)];
                return (
                  <li key={notice._id} className="flex items-start gap-3 p-4 sm:p-5">
                    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${notice.type === "promotion" ? "bg-pink text-ink" : "bg-primary-soft text-primary"}`}><Icon size={18} aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1 break-words">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold">{notice.title}</p>
                        {!notice.read ? <Pill tone="primary">New</Pill> : null}
                      </div>
                      <p className="mt-1 text-sm text-muted">{notice.body}</p>
                      {notice.stayCheck ? <StayCheck inquiryId={notice.stayCheck} /> : null}
                      <time className="mt-2 block text-xs text-muted" dateTime={new Date(notice._creationTime).toISOString()}>{manilaDateTime(notice._creationTime)}</time>
                      {bookingLinks && notice.partnerForm ? <Link href="/dashboard/partner" className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">Fill in the {notice.partnerForm} form</Link> : null}
                      {bookingLinks && notice.rideRequest ? <Link href="/dashboard/book" className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">Book your ride</Link> : null}
                      {bookingLinks && notice.bookingId ? <Link href={`/dashboard/bookings/${notice.bookingId}`} className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">View booking</Link> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty className="border-0 p-8 md:p-10">
              <EmptyHeader>
                <EmptyMedia variant="icon" className="bg-primary-soft text-primary"><Bell aria-hidden /></EmptyMedia>
                <EmptyTitle className="font-bold text-ink">{type === "all" ? "No updates yet" : "Nothing here"}</EmptyTitle>
                <EmptyDescription className="text-muted">{type === "all" ? "News about bookings, payments and safety shows here." : status === "Exhausted" ? "No updates in this category." : "No matches in this batch."}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </Card>
      )}
      <LoadOlder status={status} onLoad={() => loadMore(20)} label="Load older updates" />
    </div>
  );
}
