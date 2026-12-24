"use client";

import { countOf, dayText, ownerStayWords, pickupWords } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { BedDouble, MoreVertical, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageLoading } from "@/components/ui/loading";
import { DashboardColumns, DashboardHeading, DashboardMetric, dashboardCard } from "@/components/ui/dashboard";
import { btn, Pill } from "@/components/ui/console-ui";
import { ListCard, TakingsCard } from "@/features/business/overview-ui";
import { ShareListingCard } from "@/features/business/share-listing-card";
import { VerificationChecklist } from "@/features/business/verification-checklist";
import { PartnerTrafficCard } from "@/features/business/partner-traffic-card";
import { TrustPapersCard } from "@/features/business/trust-papers-card";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday, pesoExact } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DataTable, dataColumns, ownerTable, ownerTableHead } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";
import type { FunctionReturnType } from "convex/server";

const SETUP_LINKS = { permit: "/resort/listing", payout: "/resort/payouts", room: "/resort/rooms", photos: "/resort/listing", location: "/resort/listing", deposit: "/resort/listing" };
const weekday = (date: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const shortDate = (date: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** The resort dashboard's first page: who needs an answer, who arrives, rooms filled tonight and online takings. */
/** The dashboard query's own names for a stay, and what the owner reads. */
const STAY_WORDS = { Requested: ownerStayWords("requested"), Confirmed: ownerStayWords("confirmed"), Completed: ownerStayWords("completed") } as const;
type RecentStay = NonNullable<FunctionReturnType<typeof api.businessDashboard.resort>>["stays"][number];
const recentCol = dataColumns<RecentStay>();
const RECENT_COLUMNS = recentCol.columns([
  recentCol.accessor("guest", {
    header: "Guest",
    cell: ({ row: { original: stay } }) => <div className="flex items-center gap-3"><Avatar aria-hidden className="size-9 shrink-0"><AvatarFallback className="bg-primary-soft text-xs font-bold text-primary">{stay.guest.trim().charAt(0).toUpperCase()}</AvatarFallback></Avatar><span className="font-semibold text-ink">{stay.guest}</span></div>,
  }),
  recentCol.accessor("checkIn", { header: "Stay dates", meta: { className: "whitespace-nowrap text-muted" }, cell: ({ row: { original: stay } }) => `${shortDate(stay.checkIn)} – ${shortDate(stay.checkOut)}` }),
  recentCol.accessor((stay) => stay.room ?? "Room", { id: "room", header: "Room", meta: { className: "text-ink" } }),
  recentCol.accessor((stay) => stay.amount ?? undefined, { id: "total", header: "Total", sortUndefined: "last", meta: { className: "whitespace-nowrap font-bold text-ink" }, cell: ({ row: { original: stay } }) => stay.amount !== null ? pesoExact(stay.amount) : "—" }),
  recentCol.accessor("status", { header: "Status", cell: ({ getValue }) => <Pill tone={STAY_WORDS[getValue()].tone}>{STAY_WORDS[getValue()].label}</Pill> }),
  recentCol.display({
    id: "actions", header: () => <span className="sr-only">Actions</span>,
    cell: ({ row: { original: stay } }) => (
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${stay.guest}'s booking`} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-slate-100"><MoreVertical size={18} aria-hidden /></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem asChild><Link href={`/resort/bookings#booking-${stay.id}`} className="font-semibold">Manage booking</Link></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  }),
]);

export function ResortOverview() {
  const [bookingStatus, setBookingStatus] = useState("all");
  const today = manilaToday();
  const d = useQuery(api.businessDashboard.resort, { today });
  if (d === undefined) return <PageLoading label="Loading your stay…" />;
  if (d === null) {
    return <p className="rounded-card bg-white p-6 text-sm text-muted shadow-soft">No stay is linked to this account yet. Ask the Kadao admin to add your listing.</p>;
  }
  if (!Array.isArray(d.week) || !Array.isArray(d.stays) || !Array.isArray(d.inventory) || !Array.isArray(d.pickups) || !Array.isArray(d.reviews)) {
    return <div role="status" className="rounded-card bg-white p-6 text-sm text-muted shadow-soft">
      The resort dashboard data is unavailable. Please update the connected development backend and reload this page.
    </div>;
  }
  const c = d.counts;
  const tier = TIER_PILL[d.resort.tier];
  const occupancy = c.units ? Math.min(100, Math.round((c.staysTonight / c.units) * 100)) : 0;
  const visibleStays = d.stays.filter((stay) => bookingStatus === "all" || stay.status === bookingStatus);
  function downloadRecentBookings() {
    const rows = [
      ["Guest", "Check-in", "Check-out", "Room", "Total (PHP)", "Status"],
      ...visibleStays.map((stay) => [stay.guest, stay.checkIn, stay.checkOut, stay.room ?? "", stay.amount === null ? "" : (stay.amount / 100).toFixed(2), STAY_WORDS[stay.status].label]),
    ];
    const csv = rows.map((row) => row.map((value) => {
      const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
      return `"${safe.replaceAll('"', '""')}"`;
    }).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "recent-resort-bookings.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const weeklyTakings = d.takings.byDay.reduce((total, day) => total + day.amount, 0);
  return (
    <div className="mx-auto max-w-[88rem] space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Dashboard</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span className="sm:hidden"><Pill tone={tier.tone}>{tier.label}</Pill></span>
            {d.resort.permitExpires ? `Business permit until ${dayText(d.resort.permitExpires, true)}` : "Add a business permit to get verified."}
          </p>
        </div>
        <Link href="/resort/bookings" className={`${btn.primary} w-full sm:w-auto`}>Manage bookings</Link>
      </header>

      <section aria-label="Resort performance" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <DashboardMetric label="Rooms filled tonight" value={`${occupancy}%`} hint={`${c.staysTonight} of ${countOf(c.units, "room")}`} />
        <DashboardMetric label="Bookings this month" value={d.monthBookings > 1000 ? "1000+" : d.monthBookings} hint="Confirmed" />
        <DashboardMetric label="Guest rating" value={<span className="inline-flex flex-wrap items-center gap-2">{d.resort.ratingCount ? d.resort.rating.toFixed(1) : "—"}{d.resort.ratingCount > 0 && <Star size={18} className="fill-star text-star" aria-hidden />}</span>} hint={countOf(d.resort.ratingCount, "review")} />
        <DashboardMetric label="Earned this week" value={pesoExact(weeklyTakings)} hint="Deposits of completed stays" />
      </section>

      <DashboardColumns>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <ListCard title="Needs your answer" href="/resort/bookings" linkLabel="All bookings" empty={d.needsReply.length ? null : "Nothing waiting. New requests and inquiries appear here."}>
            {d.needsReply.map((b) => (
              <li key={b._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <b>{b.guestFirstName}</b> · {b.kind === "inquiry" ? "Question" : b.roomName ?? "Room"}
                  <span className="block text-muted">{shortDate(b.checkIn)} → {shortDate(b.checkOut)}{b.guests ? ` · ${countOf(b.guests, "guest")}` : ""}</span>
                </span>
                <Pill tone={b.kind === "inquiry" ? "primary" : "warning"}>{b.kind === "inquiry" ? "Reply" : "Confirm or decline"}</Pill>
              </li>
            ))}
          </ListCard>
          <section className={`${dashboardCard} p-5 sm:p-6`} aria-label="The next 7 days">
            <DashboardHeading title="The next 7 days" action={<Link href="/resort/calendar" className="text-sm font-semibold text-primary hover:underline">Full calendar</Link>} />
            <ol className="mt-4 grid grid-cols-7 gap-1.5 sm:gap-2">
              {d.week.map((day) => <li key={day.date} className="min-w-0 text-center">
                <p className="text-xs text-muted">{weekday(day.date)}</p>
                <div className={`mt-1 flex min-h-14 flex-col items-center justify-center rounded-xl p-1 text-xs font-semibold ${day.booked ? "bg-primary text-white" : day.pending ? "bg-accent/40 text-ink" : "bg-slate-50 text-muted"}`}>
                  <span className="text-base font-bold tabular-nums">{Number(day.date.slice(8))}</span>
                  {day.booked ? <span>{day.booked}<span className="max-sm:sr-only"> booked</span></span> : day.pending ? <span>{day.pending}<span className="max-sm:sr-only"> to answer</span></span> : <span className="sr-only">free</span>}
                  {day.booked > 0 && day.pending > 0 ? <span className="rounded-full bg-white px-1.5 text-ink">+{day.pending}<span className="max-sm:sr-only"> to answer</span></span> : null}
                </div>
              </li>)}
            </ol>
            <ul className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
              <li className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-primary" />Booked</li>
              <li className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full bg-accent" />Waiting for your answer</li>
            </ul>
          </section>
          <section className={`${dashboardCard} p-5 sm:p-6`} aria-labelledby="recent-bookings">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 id="recent-bookings" className="text-lg font-bold text-ink">Recent bookings</h2>
              <div className="flex flex-wrap items-center gap-2"><Select value={bookingStatus} onValueChange={setBookingStatus}>
                <SelectTrigger aria-label="Filter recent bookings by status" className="min-h-10 w-auto rounded-xl bg-slate-50 font-semibold"><SelectValue /></SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="Requested">{STAY_WORDS.Requested.label}</SelectItem>
                  <SelectItem value="Confirmed">{STAY_WORDS.Confirmed.label}</SelectItem>
                  <SelectItem value="Completed">{STAY_WORDS.Completed.label}</SelectItem>
                </SelectContent>
              </Select><Button type="button" onClick={downloadRecentBookings} variant="outline">Download</Button></div>
            </div>
            <DataTable label="Recent bookings" data={visibleStays} columns={RECENT_COLUMNS} getRowId={(stay) => stay.id} empty={d.stays.length ? "No recent bookings with this status." : "No bookings yet. They appear here once guests book."}
              className={cn(ownerTable, "min-w-[640px]")} headClassName={ownerTableHead} bodyClassName="divide-y divide-line" />
            <Link href="/resort/bookings" className="mt-4 inline-flex text-sm font-bold text-primary hover:underline">View all bookings</Link>
          </section>
          <div id="resort-takings" className="scroll-mt-24"><TakingsCard takings={d.takings} done={["stay completed", "stays completed"]} heldHint="Until the stay is completed" /></div>
          <ListCard title="Guest reviews" href="/resort/reviews" linkLabel="All reviews" empty={d.reviews.length ? null : "No approved guest reviews yet."}>
            {d.reviews.map((review) => <li className="py-3 text-sm" key={review.id}>
              <p className="font-bold text-ink">{review.rating}/5</p><p className="mt-1 line-clamp-3 break-words text-muted">{review.comment}</p>
            </li>)}
          </ListCard>
        </div>
        <div className="min-w-0 space-y-5">
          <VerificationChecklist links={SETUP_LINKS} extra={d.setup.filter((i) => i.key !== "permit" && i.key !== "rooms").map((i) => ({ ...i, id: i.key }))} />
          <ListCard title="Next arrivals" href="/resort/bookings" linkLabel="All stays" empty={d.arrivals.length ? null : "No confirmed arrivals yet."}>
            {d.arrivals.map((a) => (
              <li key={a._id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><b>{shortDate(a.checkIn)}</b> · {a.guestFirstName} · {a.roomName ?? "Room"}</span>
                <Pill tone={a.depositPaid ? "success" : "neutral"}>{a.depositPaid ? "Deposit paid" : "No online deposit"}</Pill>
              </li>
            ))}
          </ListCard>
          <ListCard title="Rooms" href="/resort/rooms" linkLabel="Manage" empty={d.inventory.length ? null : "Add a room type to get started."}>
            {d.inventory.map((room) => <li key={room.id} className="flex items-center justify-between gap-2 py-3 text-sm">
              <div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-cream text-primary"><BedDouble size={18} aria-hidden /></span><div><p className="font-bold text-ink">{room.name}</p><p className="text-xs text-muted">{Math.max(0, room.units - room.used)} of {room.units} free tonight</p></div></div>
              <div className="text-right"><b>{pesoExact(room.rate)}</b><p className="text-xs text-muted">per night</p></div>
            </li>)}
            <li className="pt-4"><Link href="/resort/rooms#add-room" className="flex min-h-11 items-center justify-center rounded-2xl border border-dashed border-line text-sm font-bold text-muted hover:border-primary hover:text-primary">+ Add Room Type</Link></li>
          </ListCard>
          <div id="driver-pickups" className="scroll-mt-24"><ListCard title="Driver pickups" href="/resort/bookings" linkLabel="View stays" empty={d.pickups.length ? null : "No driver pickups under way."}>
            {d.pickups.map((pickup) => <li key={pickup.id} className="py-3 text-sm">
              <p className="font-bold">{pickup.pickup}</p><p className="text-xs text-muted">{shortDate(pickup.date)} · {pickupWords(pickup.status).label}</p>
            </li>)}
          </ListCard>
          </div>
        </div>
      </DashboardColumns>

      <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
        <PartnerTrafficCard />
        <TrustPapersCard />
        <ShareListingCard path={`/resorts/${d.resort._id}`} name={d.resort.name} listed />
      </div>
    </div>
  );
}
