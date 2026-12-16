"use client";

import { countOf } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useQuery } from "convex/react";
import { ArrowRight, BedDouble, MoreVertical, ShieldCheck, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageLoading } from "@/components/ui/loading";
import { DashboardColumns, DashboardHeading, DashboardMetric, dashboardCard } from "@/components/ui/dashboard";
import { btn, Pill, TableScroll } from "@/components/ui/console-ui";
import { ListCard, SetupChecklist, TakingsCard } from "@/features/business/overview-ui";
import { ShareListingCard } from "@/features/business/share-listing-card";
import { VerificationChecklist } from "@/features/business/verification-checklist";
import { PartnerTrafficCard } from "@/features/business/partner-traffic-card";
import { TrustPapersCard } from "@/features/business/trust-papers-card";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { manilaToday, pesoExact } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const SETUP_LINKS = { permit: "/resort/listing", photos: "/resort/listing", rooms: "/resort/rooms", location: "/resort/listing", deposit: "/resort/listing" };
const shortDate = (date: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** The resort dashboard's first page: who needs an answer, who arrives, rooms filled tonight and online takings. */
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
      ...visibleStays.map((stay) => [stay.guest, stay.checkIn, stay.checkOut, stay.room ?? "", stay.amount === null ? "" : (stay.amount / 100).toFixed(2), stay.status]),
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
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primary">Resort dashboard</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{d.resort.name}</h1>
        </div>
        <Pill tone={tier.tone}>{tier.label}</Pill>
      </header>

      <section className={`flex flex-wrap items-center justify-between gap-4 ${dashboardCard} bg-linear-to-br from-white to-slate-50 p-6 sm:p-8`}>
        <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
          <span className="grid size-12 sm:size-14 shrink-0 place-items-center rounded-2xl bg-primary text-white shadow-sm"><ShieldCheck size={26} aria-hidden /></span>
          <div><p className="text-lg font-bold text-ink">Verification Status <span className={d.resort.tier === "verified" ? "text-success" : "text-muted"}>{tier.label}</span></p>
            <p className="text-sm text-muted">{d.resort.permitExpires ? `Business permit expires ${shortDate(d.resort.permitExpires)}` : "Add a business permit to get verified."}</p>
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          <Link href="/resort/listing" className={`${btn.outline} flex min-h-11 flex-1 items-center justify-center px-5 py-3 sm:flex-none`}>Update permit</Link>
          <Link href="/resort/bookings" className={`${btn.primary} flex min-h-11 flex-1 items-center justify-center whitespace-nowrap px-5 py-3 sm:flex-none`}>Manage bookings</Link>
        </div>
      </section>

      <section aria-label="Resort performance" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetric label="Occupancy tonight" value={`${occupancy}%`} hint={<>
          <span className="block">{c.staysTonight} of {c.units} rooms reserved</span>
          <span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-primary" style={{ width: `${occupancy}%` }} /></span>
        </>} />
        <DashboardMetric label="Bookings this month" value={d.monthBookings > 1000 ? "1000+" : d.monthBookings} hint="Confirmed bookings" />
        <DashboardMetric label="Guest rating" value={<span className="inline-flex flex-wrap items-center gap-2">{d.resort.ratingCount ? d.resort.rating.toFixed(1) : "—"}{d.resort.ratingCount > 0 && <Star size={18} className="fill-star text-star" aria-hidden />}</span>} hint={`${d.resort.ratingCount} reviews`} />
        <DashboardMetric label="Online takings this week" value={pesoExact(weeklyTakings)} hint="Released deposits" />
      </section>

      <DashboardColumns>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <section className={`${dashboardCard} p-5 sm:p-6`} aria-label="Booking Overview">
            <DashboardHeading title="Booking Overview" action={<ul className="flex flex-wrap gap-3 text-xs text-muted">
              <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />Booked</li>
              <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-accent" />Pending</li>
              <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-slate-200" />No bookings</li>
            </ul>} />
            <ol className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
              {d.week.map((day) => <li key={day.date} className="min-w-0">
                <p className="mb-2 text-center text-[10px] font-bold uppercase text-muted">{shortDate(day.date)}</p>
                <div className={`flex min-h-16 flex-col justify-center rounded-xl border border-transparent p-2 text-center text-xs font-semibold ${day.booked ? "bg-primary text-white" : day.pending ? "bg-accent text-ink" : "border-dashed border-line bg-slate-50 text-muted"}`}>
                  {day.booked > 0 && <span>{day.booked} booked</span>}
                  {day.pending > 0 && <span>{day.pending} pending</span>}
                  {!day.booked && !day.pending && <span>No bookings</span>}
                </div>
              </li>)}
            </ol>
            <Link href="/resort/calendar" className="mx-auto mt-4 flex min-h-11 w-fit items-center gap-2 text-sm font-bold text-primary hover:underline">View full calendar <ArrowRight size={15} aria-hidden /></Link>
          </section>
          <section className={`${dashboardCard} p-5 sm:p-6`} aria-labelledby="recent-bookings">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 id="recent-bookings" className="text-lg font-bold text-ink">Recent Bookings</h2>
              <div className="flex flex-wrap items-center gap-2"><Select value={bookingStatus} onValueChange={setBookingStatus}>
                <SelectTrigger aria-label="Filter recent bookings by status" className="min-h-10 w-auto rounded-xl bg-slate-50 font-semibold"><SelectValue /></SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="Requested">Requested</SelectItem>
                  <SelectItem value="Confirmed">Confirmed</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                </SelectContent>
              </Select><Button type="button" onClick={downloadRecentBookings} variant="outline">Download report</Button></div>
            </div>
            <TableScroll label="Recent bookings">
              <Table className="w-full min-w-[640px] text-left text-sm">
                <TableHeader className="border-b border-line text-[10px] font-bold uppercase tracking-wider text-muted">
                  <TableRow><TableHead className="px-3 py-3">Guest</TableHead><TableHead className="px-3 py-3">Stay dates</TableHead><TableHead className="px-3 py-3">Room</TableHead><TableHead className="px-3 py-3">Total</TableHead><TableHead className="px-3 py-3">Status</TableHead><TableHead className="px-3 py-3"><span className="sr-only">Actions</span></TableHead></TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-line">
                  {visibleStays.map((stay) => (
                    <TableRow key={stay.id}>
                      <TableCell className="px-3 py-4"><div className="flex items-center gap-3"><Avatar aria-hidden className="size-9 shrink-0"><AvatarFallback className="bg-primary-soft text-xs font-bold text-primary">{stay.guest.trim().charAt(0).toUpperCase()}</AvatarFallback></Avatar><span className="font-semibold text-ink">{stay.guest}</span></div></TableCell>
                      <TableCell className="whitespace-nowrap px-3 py-4 text-muted">{shortDate(stay.checkIn)} – {shortDate(stay.checkOut)}</TableCell>
                      <TableCell className="px-3 py-4 text-ink">{stay.room ?? "Room"}</TableCell>
                      <TableCell className="whitespace-nowrap px-3 py-4 font-bold text-ink">{stay.amount !== null ? pesoExact(stay.amount) : "—"}</TableCell>
                      <TableCell className="px-3 py-4"><Pill tone={stay.status === "Requested" ? "warning" : stay.status === "Completed" ? "neutral" : "success"}>{stay.status}</Pill></TableCell>
                      <TableCell className="px-3 py-4">
                        <DropdownMenu>
                          <DropdownMenuTrigger aria-label={`Actions for ${stay.guest}'s booking`} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-slate-100"><MoreVertical size={18} aria-hidden /></DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem asChild><Link href={`/resort/bookings#booking-${stay.id}`} className="font-semibold">Manage booking</Link></DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableScroll>
            {visibleStays.length === 0 && <p className="py-5 text-sm text-muted">No recent bookings match this status.</p>}
            <p className="mt-3 text-xs text-muted">The report includes the recent bookings shown here.</p>
            <Link href="/resort/bookings" className="mt-4 inline-flex text-sm font-bold text-primary hover:underline">View all bookings</Link>
          </section>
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
          <div id="resort-takings" className="scroll-mt-24"><TakingsCard takings={d.takings} done={["stay completed", "stays completed"]} heldHint="Until the stay is completed" /></div>
        </div>
        <div className="min-w-0 space-y-5">
          <ListCard title="Inventory" href="/resort/rooms" linkLabel="Manage all" empty={d.inventory.length ? null : "Add a room type to get started."}>
            {d.inventory.map((room) => <li key={room.id} className="flex items-center justify-between gap-2 py-3 text-sm">
              <div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-cream text-primary"><BedDouble size={18} aria-hidden /></span><div><p className="font-bold text-ink">{room.name}</p><p className="text-xs text-muted">{Math.max(0, room.units - room.used)} of {room.units} free tonight</p></div></div>
              <div className="text-right"><b>{pesoExact(room.rate)}</b><p className="text-xs text-muted">per night</p></div>
            </li>)}
            <li className="pt-4"><Link href="/resort/rooms#add-room" className="flex min-h-11 items-center justify-center rounded-2xl border border-dashed border-line text-sm font-bold text-muted hover:border-primary hover:text-primary">+ Add Room Type</Link></li>
          </ListCard>
          <div id="driver-pickups" className="scroll-mt-24"><ListCard title="Driver pickups" href="/resort/bookings" linkLabel="View stays" empty={d.pickups.length ? null : "No driver pickups under way."}>
            {d.pickups.map((pickup) => <li key={pickup.id} className="py-3 text-sm">
              <p className="font-bold">{pickup.pickup}</p><p className="text-xs text-muted">{shortDate(pickup.date)} · {pickup.status === "offering" ? "Finding driver" : pickup.status === "accepted" ? "Driver assigned" : "On the way"}</p>
            </li>)}
          </ListCard>
          </div>
          <ListCard title="Guest reviews" href="/resort/reviews" linkLabel="All reviews" empty={d.reviews.length ? null : "No approved guest reviews yet."}>
            {d.reviews.map((review) => <li className="py-3 text-sm" key={review.id}>
              <p className="font-bold text-ink">{review.rating}/5</p><p className="mt-1 line-clamp-3 break-words text-muted">{review.comment}</p>
            </li>)}
          </ListCard>
          <VerificationChecklist links={{ permit: "/resort/listing", payout: "/resort/payouts", room: "/resort/rooms" }} />
          <SetupChecklist items={d.setup} links={SETUP_LINKS} />
          <TrustPapersCard />
          <PartnerTrafficCard />
          <ShareListingCard path={`/resorts/${d.resort._id}`} name={d.resort.name} listed />
          <ListCard title="Next arrivals" href="/resort/bookings" linkLabel="All stays" empty={d.arrivals.length ? null : "No confirmed arrivals yet."}>
            {d.arrivals.map((a) => (
              <li key={a._id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><b>{shortDate(a.checkIn)}</b> · {a.guestFirstName} · {a.roomName ?? "Room"}</span>
                <Pill tone={a.depositPaid ? "success" : "neutral"}>{a.depositPaid ? "Deposit paid" : "No online deposit"}</Pill>
              </li>
            ))}
          </ListCard>
          <nav aria-label="Shortcuts" className="grid grid-cols-2 gap-2 text-sm font-semibold">
            {[["Rooms & offers", "/resort/rooms"], ["Listing", "/resort/listing"], ["Bookings", "/resort/bookings"], ["Public page", `/resorts/${d.resort._id}`]].map(([label, href]) => (
              <Link key={href} href={href} className="flex min-h-11 items-center justify-center rounded-2xl border border-line bg-white px-3 text-center text-ink transition hover:border-primary hover:text-primary">{label}</Link>
            ))}
          </nav>
        </div>
      </DashboardColumns>
    </div>
  );
}
