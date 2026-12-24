"use client";

import { dayRange, dayText } from "@kadao/core";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { dialogActions } from "@/components/ui/dialog-styles";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { BedDouble, Camera, MapPin, Plus, ShieldCheck, X } from "lucide-react";

import { DashboardColumns, DashboardMetric } from "@/components/ui/dashboard";
import { Alert, PageHeader, Pill, Section } from "@/components/ui/console-ui";
import { CancelWithReason } from "@/components/ui/cancel-with-reason";
import { Badge } from "@/components/ui/badge";
import { Loading, PageLoading } from "@/components/ui/loading";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { LoadOlder } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaAt, manilaDate, manilaDateTime, manilaToday, peso } from "@/lib/format";

import { PermitUpload } from "./permit-upload";
import { ResortCalendar } from "./resort-calendar";
import { MapPinForm } from "@/features/maps/map-pin-form";
import { ResortReviews } from "./resort-reviews";
import { StayOwnerTools } from "./stay-owner-tools";
import { useGuestPickup } from "./use-guest-pickup";
import { ChatToggle } from "@/features/chat/chat-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Modal, type ModalHandle } from "@/components/ui/modal";
import { DataTable, dataColumns, ownerTable, ownerTableHead } from "@/components/ui/data-table";
import { cn } from "@/lib/cn";
import { CheckInScanButton } from "@/features/check-in/check-in-scanner";
import { needsCheckInScan } from "@kadao/core";

export type ResortSection = "bookings" | "calendar" | "rooms" | "reviews" | "listing";

const PICKUP_STATUS: Record<string, string> = {
  offering: "Finding a driver",
  accepted: "Driver on the way",
  in_progress: "On the way to you",
  completed: "Arrived",
  cancelled: "Cancelled",
};

const HEADERS: Record<ResortSection, { title: string; summary: string }> = {
  bookings: { title: "Bookings", summary: "Answer guest requests and inquiries, follow confirmed stays and driver pick-ups." },
  calendar: { title: "Calendar", summary: "Booked, closed and free units per room and night. Close nights for repairs or private use." },
  rooms: { title: "Rooms & Rates", summary: "Room types, rates, how many of each, and stay promotions." },
  reviews: { title: "Guests & Reviews", summary: "What guests wrote about their stay, and your public replies." },
  listing: { title: "My Listing", summary: "What guests see, your map location, deposit and business permit." },
};

/** D-08: one page of the resort owner's dashboard (the overview lives in resort-overview.tsx). */
export function ResortConsole({ section }: { section: ResortSection }) {
  const d = useQuery(api.resorts.dashboard, { onDate: manilaToday() });
  if (d === undefined) return <PageLoading />;
  return (
    <div className="mx-auto max-w-[88rem] space-y-6 sm:space-y-8">
      <PageHeader {...HEADERS[section]} actions={section === "bookings" ? <CheckInScanButton /> : undefined} />
      {section === "bookings" ? <BookingsPage d={d} /> : null}
      {section === "calendar" ? <ResortCalendar /> : null}
      {section === "reviews" ? <ResortReviews /> : null}
      {section === "rooms" ? <StayOwnerTools resort={d.resort} rooms={d.rooms} part="rooms" /> : null}
      {section === "listing" ? <ListingPage d={d} /> : null}
    </div>
  );
}

type Dashboard = FunctionReturnType<typeof api.resorts.dashboard>;
const stayCol = dataColumns<FunctionReturnType<typeof api.resorts.confirmedStayPage>["page"][number]>();

function ListingPage({ d }: { d: Dashboard }) {
  const setLocation = useMutation(api.resorts.setLocation);
  const tier = TIER_PILL[d.resort.tier];
  const permitDialog = useRef<ModalHandle>(null);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetric label="Verification" value={<Pill tone={tier.tone}>{tier.label}</Pill>} hint={d.resort.permit?.expiresOn ? `Expires ${dayText(d.resort.permit.expiresOn, true)}` : "Permit details"} icon={<ShieldCheck size={20} className="text-primary" aria-hidden />} />
        <DashboardMetric label="Room types" value={d.rooms.length} hint={`${d.rooms.reduce((total, room) => total + room.units, 0)} rooms total`} icon={<BedDouble size={20} className="text-primary" aria-hidden />} />
        <DashboardMetric label="Property photos" value={d.resort.photoCount} hint="In your gallery" icon={<Camera size={20} className="text-primary" aria-hidden />} />
        <DashboardMetric label="Pickup location" value={d.resort.location ? "Set" : "Not set"} hint="Resort entrance" icon={<MapPin size={20} className="text-primary" aria-hidden />} />
      </div>
      <Section variant="admin" title="Verification" action={<Button type="button" variant="outline" onClick={() => permitDialog.current?.showModal()}>Manage permit</Button>}>
        <div className="flex flex-wrap items-center gap-3"><Pill tone={tier.tone}>{tier.label}</Pill><p className="text-sm text-muted">{d.resort.permit?.status === "on_file" ? `Business permit on file ${d.resort.permit.expiresOn ? `until ${dayText(d.resort.permit.expiresOn, true)}` : "(no expiry date)"}.` : d.resort.permit ? "Business permit in process." : "Add a business permit to get the Verified badge."}</p></div>
        <Modal title="" ref={permitDialog} labelledBy="permit-dialog-title" className="max-w-2xl">
          <div className="flex items-center justify-between"><h2 id="permit-dialog-title" className="text-xl font-bold">Business permit</h2><Button type="button" aria-label="Close" variant="ghost" size="icon" onClick={() => permitDialog.current?.close()}><X size={20} aria-hidden /></Button></div>
          <PermitUpload />
        </Modal>
      </Section>
      <StayOwnerTools resort={d.resort} rooms={d.rooms} part="listing" />
      <div className="rounded-[2rem] bg-white p-6 shadow-soft sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-bold text-ink">Online booking deposit</h2><p className="mt-1 max-w-2xl text-sm text-muted">Choose how much guests pay online after you confirm their stay. The remainder is due at check-in.</p></div><Pill tone="primary">{d.resort.depositPercent === null ? "Town default" : `${d.resort.depositPercent}% deposit`}</Pill></div>
        <DepositForm current={d.resort.depositPercent} />
      </div>
      <Section variant="admin" title="Resort pickup location"><MapPinForm location={d.resort.location} save={(location) => setLocation({ location })} title="Public pickup pin" pinLabel="Resort pickup"
        help="Put the pin on the resort entrance where guests meet their driver. It also puts you on the map in the Kadao app." /></Section>
      <Link href={`/resorts/${d.resort._id}`} className="inline-flex min-h-11 items-center font-bold text-primary hover:underline">View public listing</Link>
    </>
  );
}

function BookingsPage({ d }: { d: Dashboard }) {
  const respond = useMutation(api.resorts.respond);
  const completeStay = useMutation(api.resorts.completeStay);
  const cancelByPlace = useMutation(api.resorts.cancelByPlace);
  const confirmedPage = usePaginatedQuery(api.resorts.confirmedStayPage, {}, { initialNumItems: 15 });
  const replyInquiry = useMutation(api.resorts.replyInquiry);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [stayStatus, setStayStatus] = useState("all");
  const [staySort, setStaySort] = useState("newest");
  const [stayFrom, setStayFrom] = useState("");
  const [stayUntil, setStayUntil] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});
  const today = manilaToday();
  const pickup = useGuestPickup(today);
  const stayColumns = useMemo(() => stayCol.columns([
    stayCol.accessor((r) => r.guestName ?? r.guestFirstName, {
      id: "guest", header: "Guest", meta: { className: "font-bold text-ink" },
      cell: ({ row: { original: r } }) => (
        <>
          {r.guestName ?? r.guestFirstName}{r.depositPaid && <span className="block text-xs font-normal text-success">Deposit paid</span>}
          {r.guestPhone && <a href={`tel:${r.guestPhone.replace(/[^+0-9]/g, "")}`} className="block text-xs font-normal text-primary">{r.guestPhone}</a>}
          {r.guestFacebook && <a href={r.guestFacebook} target="_blank" rel="noopener noreferrer" className="block text-xs font-normal text-primary underline">Facebook or Messenger</a>}
          {!r.isManual ? <div className="mt-2 min-w-72 font-normal"><ChatToggle thread={{ kind: "stay", id: r._id }} label="Message" /></div> : null}
        </>
      ),
    }),
    stayCol.accessor((r) => r.roomName ?? "Room", { id: "room", header: "Room" }),
    stayCol.accessor("checkIn", { header: "Check-in", meta: { className: "whitespace-nowrap" }, cell: ({ getValue }) => dayText(getValue()) }),
    stayCol.accessor("checkOut", { header: "Check-out", meta: { className: "whitespace-nowrap" }, cell: ({ getValue }) => dayText(getValue()) }),
    stayCol.accessor((r) => r.completedAt !== null ? "Completed" : r.checkOut <= today ? "Ready to complete" : "Confirmed", {
      id: "status", header: "Status",
      cell: ({ row: { original: r }, getValue }) => <Pill tone={r.completedAt !== null ? "success" : r.checkOut <= today ? "warning" : "primary"}>{getValue()}</Pill>,
    }),
    stayCol.display({
      id: "action", header: "Action",
      cell: ({ row: { original: r } }) => (
        <>
          {r.completedAt !== null ? <span className="text-muted">—</span> : r.checkOut <= today && !r.isManual && needsCheckInScan(r.checkIn) && !(r.checkedInAt !== null && r.checkOut < today) ? <span className={`text-xs font-semibold ${r.checkedInAt !== null ? "text-primary" : "text-warning"}`}>{r.checkedInAt !== null ? "Checked in · scan the guest's QR at check-out" : "Not checked in · scan the guest's QR"}</span> : r.checkedInAt !== null && r.checkOut > today ? <Pill tone="success">Checked in</Pill> : r.checkOut <= today ? <Button type="button" disabled={pending !== null} variant="outline" onClick={() => act(r._id, () => completeStay({ resortBookingId: r._id }))}>Mark completed</Button> : r.pickupBookingId ? <Pill tone="primary">{PICKUP_STATUS[r.pickupStatus ?? ""] ?? r.pickupStatus}</Pill> : r.isManual ? <span className="text-xs text-muted">Manual booking</span> : r.checkIn === today ? <Button type="button" disabled={pending !== null || pickup.busy !== null} variant="soft" onClick={() => void pickup.reviewPickup(r._id)}>{pickup.busy === r._id ? "Reviewing pick-up..." : "Request a pick-up"}</Button> : <span className="text-xs text-muted">Pick-up available on check-in day</span>}
          {r.completedAt === null && r.checkIn >= today && !r.pickupBookingId ? <div className="mt-2 font-normal"><CancelWithReason label="Cancel stay" confirmLabel="Cancel this stay" note={r.depositPaid ? "The guest gets the deposit and Kadao's fee back in full." : "The dates open again."} onCancel={(reason) => cancelByPlace({ resortBookingId: r._id, reason })} /></div> : null}
        </>
      ),
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- act and pickup are rebuilt each render; their inputs are listed.
  ]), [today, pending, pickup.busy, completeStay, cancelByPlace]);

  const act = (id: string, fn: () => Promise<unknown>) => {
    setError(null);
    setPending(id);
    fn()
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setPending(null));
  };

  const visibleStays = confirmedPage.results.filter((stay) => {
    const status = stay.completedAt !== null ? "completed" : stay.checkOut <= today ? "ready" : "upcoming";
    return (stayStatus === "all" || status === stayStatus) && (!stayFrom || stay.checkIn >= stayFrom) && (!stayUntil || stay.checkIn <= stayUntil);
  }).slice().sort((a, b) => staySort === "oldest" ? a.checkIn.localeCompare(b.checkIn) : b.checkIn.localeCompare(a.checkIn));
  const open = d.requests.filter((r) => r.status === "requested" || (r.status === "inquiry" && !r.reply));
  const confirmed = d.requests.filter((r) => r.status === "confirmed");
  const declined = d.requests.filter((r) => r.status === "declined");
  const activePickups = confirmed.filter((r) => r.pickupStatus && ["offering", "accepted", "in_progress"].includes(r.pickupStatus));
  const week = Array.from({ length: 7 }, (_, offset) => {
    const date = manilaDate(manilaAt(offset, 12));
    return { date, arrivals: confirmed.filter((stay) => stay.checkIn === date).length };
  });

  return (
    <>
      {error ? <Alert>{error}</Alert> : null}
      {pickup.error ? <Alert>{pickup.error}</Alert> : null}
      <DashboardColumns>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Section variant="admin" title="New requests and inquiries" count={open.length} action={<ManualRequest rooms={d.rooms} />}>
            {open.length === 0 ? <p className="text-sm text-muted">Nothing new.</p> : null}
            <ul className="divide-y divide-line">
              {open.map((r) => (
                <li id={`booking-${r._id}`} key={r._id} className="grid scroll-mt-24 gap-4 py-5 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0 flex-1 space-y-2 sm:min-w-56">
                    <p className="font-bold text-ink">{r.guestName ?? r.guestFirstName}{r.guestPhone && <span className="ml-2 font-normal text-muted">{r.guestPhone}</span>}</p>
                    {r.guestFacebook && <a href={r.guestFacebook} target="_blank" rel="noopener noreferrer" className="inline-flex text-sm font-semibold text-primary underline">Facebook or Messenger</a>}
                    <div className="flex flex-wrap gap-2">
                      <Badge className="bg-primary-soft text-primary">{r.status === "inquiry" ? "Inquiry" : r.roomName ?? "Room"}</Badge>
                      <Badge className="bg-[#BDB2FF]/25 text-[#554398]">{dayRange(r.checkIn, r.checkOut)}{r.nights ? ` - ${r.nights} ${r.nights === 1 ? "night" : "nights"}` : ""}</Badge>
                      {r.guests && <Badge className="bg-[#FFD6E0]/60 text-[#9b3658]">{r.guests} {r.guests === 1 ? "guest" : "guests"}</Badge>}
                      {r.stayPrice && <Badge className="bg-slate-100 text-ink">{peso(r.stayPrice.total)} total</Badge>}
                    </div>
                    {r.answerBy ? <p className="text-xs font-semibold text-warning">Answer by {manilaDateTime(r.answerBy)}, or the request closes.</p> : null}
                    {r.message && !/^DEMO-(OWNER|STAY)-/.test(r.message) && <p className="text-muted">{r.message}</p>}
                    {!r.isManual ? <ChatToggle thread={{ kind: "stay", id: r._id }} label={`Message ${r.guestFirstName}`} /> : null}
                  </div>
                  {r.status === "requested" ? (
                    <span className="flex flex-wrap gap-2 sm:justify-end">
                      <Button disabled={pending !== null} variant="outline" onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: false }))}>
                        Decline
                      </Button>
                      <Button disabled={pending !== null || r.checkIn < today} onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: true }))}>
                        Confirm
                      </Button>
                    </span>
                  ) : (
                    <span className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                      <Input aria-label={`Reply to ${r.guestFirstName}`}
                        className="h-9 min-w-0 flex-1 sm:min-w-64"
                        maxLength={1000}
                        placeholder="Reply to the guest"
                        value={replies[r._id] ?? ""}
                        onChange={(ev) => setReplies({ ...replies, [r._id]: ev.target.value })}
 />
                      <Button disabled={pending !== null || !(replies[r._id] ?? "").trim()}
                        
                        onClick={() => act(r._id, () => replyInquiry({ resortBookingId: r._id, reply: replies[r._id] ?? "" }))}
 >
                        Send reply
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          <Section variant="admin" title="Confirmed stays">
            <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <label className="text-xs font-semibold text-muted">Status<Select value={stayStatus} onValueChange={(v) => setStayStatus(v)}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All stays</SelectItem><SelectItem value="upcoming">Upcoming or current</SelectItem><SelectItem value="ready">Ready to complete</SelectItem><SelectItem value="completed">Completed</SelectItem></SelectContent></Select></label>
              <label className="text-xs font-semibold text-muted">Check-in from<DatePicker className="mt-1" value={stayFrom} max={stayUntil || undefined} onChange={(day) => setStayFrom(day)} /></label>
              <label className="text-xs font-semibold text-muted">Check-in through<DatePicker className="mt-1" value={stayUntil} min={stayFrom || undefined} onChange={(day) => setStayUntil(day)} /></label>
              <label className="text-xs font-semibold text-muted">Sort loaded stays<Select value={staySort} onValueChange={(v) => setStaySort(v)}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="newest">Latest check-in</SelectItem><SelectItem value="oldest">Earliest check-in</SelectItem></SelectContent></Select></label>
            </div>
            <p className="mb-3 text-xs text-muted">Filters and sorting apply to the stays loaded below. Load older stays to include them.</p>
            {confirmedPage.status === "LoadingFirstPage" ? <Loading label="Loading confirmed stays..." /> : visibleStays.length === 0 ? <p className="py-3 text-sm text-muted">No loaded stays match these filters.</p> : (
              <DataTable label="Confirmed stays" data={visibleStays} columns={stayColumns} getRowId={(r) => r._id} rowDomId={(r) => `booking-${r._id}`}
                complete={confirmedPage.status === "Exhausted"} empty="No loaded stays match these filters." rowClassName={() => "scroll-mt-24"}
                className={cn(ownerTable, "min-w-[760px]")} headClassName={ownerTableHead} bodyClassName="divide-y divide-line" />
            )}
            <LoadOlder status={confirmedPage.status} onLoad={() => confirmedPage.loadMore(15)} label="Show older stays" />
            <p className="mt-3 text-xs text-muted">A pick-up is a private ride from the terminal to your resort at Kadao&apos;s ride rates, offered to the next driver at once. The full price is charged to your resort; the guest and driver handle no cash.</p>
          </Section>

          {declined.length > 0 ? (
            <Section variant="admin" title="Declined" count={declined.length}>
              <ul className="text-sm text-muted">
                {declined.map((r) => (
                  <li key={r._id}>
                    {r.guestFirstName} · {r.roomName} · {dayRange(r.checkIn, r.checkOut)}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
        <aside className="min-w-0 space-y-5">
          <Section variant="admin" title="Arrivals this week">
            <ol className="grid grid-cols-2 gap-2">
              {week.map(({ date, arrivals }) => (
                <li key={date} className="rounded-xl border border-line bg-cream px-3 py-2 text-sm">
                  <time dateTime={date} className="block font-semibold text-ink">
                    {new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date))}
                  </time>
                  <span className="text-muted">{arrivals} {arrivals === 1 ? "arrival" : "arrivals"}</span>
                </li>
              ))}
            </ol>
          </Section>
          <Section variant="admin" title="Active pick-ups" count={activePickups.length}>
            {activePickups.length === 0 ? <p className="text-sm text-muted">No pick-ups are under way.</p> : (
              <ul className="divide-y divide-line">
                {activePickups.map((r) => (
                  <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span><b>{r.guestFirstName}</b> · {r.roomName}</span>
                    <Pill tone="primary">{PICKUP_STATUS[r.pickupStatus ?? ""]}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </aside>
      </DashboardColumns>
    </>
  );
}

function ManualRequest({ rooms }: { rooms: Dashboard["rooms"] }) {
  const dialog = useRef<ModalHandle>(null);
  const submitting = useRef(false);
  const create = useMutation(api.resorts.manualRequest);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [checkIn, setCheckIn] = useState(manilaToday());
  useEffect(() => { if (window.location.hash === "#manual-request") dialog.current?.showModal(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true); setError("");
    try {
      await create({ roomId: String(data.get("room")) as Dashboard["rooms"][number]["_id"], guestName: String(data.get("name") ?? ""), phone: String(data.get("phone") ?? ""), facebook: String(data.get("facebook") ?? ""), checkIn: String(data.get("checkIn") ?? ""), checkOut: String(data.get("checkOut") ?? ""), guests: Number(data.get("guests")), note: String(data.get("note") ?? "") });
      form.reset(); setCheckIn(manilaToday()); dialog.current?.close();
    } catch (failure) { setError(errorText(failure)); } finally { submitting.current = false; setPending(false); }
  }
  return <>
    <Button type="button" id="manual-request" disabled={!rooms.length} onClick={() => { setError(""); dialog.current?.showModal(); }}><Plus size={16} className="inline" aria-hidden /> Add booking request</Button>
    <Modal title="" ref={dialog} labelledBy="manual-request-title" onCancel={(event) => { if (pending) event.preventDefault(); }} className="max-w-xl">
      <div className="mb-5 flex items-center justify-between"><h2 id="manual-request-title" className="text-xl font-bold">Add booking request</h2><Button type="button" aria-label="Close" disabled={pending} variant="ghost" size="icon" onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></Button></div>
      <p className="mb-4 text-sm text-muted">Record a walk-in or a request received outside Kadao. Confirm it to reserve the room. Payment is arranged with the guest.</p>
      <form className="space-y-4" onSubmit={(event) => void submit(event)}><fieldset disabled={pending} className="space-y-4">
        <label className="block text-sm font-bold">Guest name<Input name="name" className="mt-1" maxLength={120} required /></label>
        <label className="block text-sm font-bold">Phone number (optional)<Input name="phone" type="tel" className="mt-1" maxLength={40} /></label>
        <label className="block text-sm font-bold">Facebook or Messenger link (optional)<Input name="facebook" type="url" placeholder="https://facebook.com/..." className="mt-1" maxLength={500} /></label>
        <label className="block text-sm font-bold">Room type<Select name="room" required defaultValue={rooms[0]?._id}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{rooms.map((room) => <SelectItem key={room._id} value={room._id}>{room.name} - up to {room.capacity} guests</SelectItem>)}</SelectContent></Select></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">Check-in<DatePicker name="checkIn" className="mt-1" min={manilaToday()} value={checkIn} onChange={(day) => setCheckIn(day)} required /></label><label className="block text-sm font-bold">Check-out<DatePicker name="checkOut" className="mt-1" min={checkIn} required /></label></div>
        <label className="block text-sm font-bold">Guests<Input name="guests" type="number" className="mt-1" min={1} max={50} defaultValue={1} required /></label>
        <label className="block text-sm font-bold">Notes<Textarea name="note" className="mt-1 min-h-20 py-2" maxLength={500} /></label>
      </fieldset>{error && <Alert>{error}</Alert>}<div className={dialogActions}><Button type="button" variant="outline" disabled={pending} onClick={() => dialog.current?.close()}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save request"}</Button></div></form>
    </Modal>
  </>;
}

/** The place's own deposit for online bookings; Kadao adds only its flat booking fee. */
function DepositForm({ current }: { current: number | null }) {
  const save = useMutation(api.resorts.setDepositPercent);
  const [value, setValue] = useState(current === null ? "" : String(current));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const n = Number(value);
  const valid = value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 100;
  return (
    <div className="mt-5 rounded-2xl border border-white bg-white p-5 text-sm">
      <label className="block font-semibold text-ink" htmlFor="deposit-percent">Deposit for online bookings (%)</label>
      <p className="mb-2 text-xs text-muted">Guests pay this share of the stay online after you confirm, plus Kadao&apos;s booking fee; the rest at check-in. {current === null ? "Not set: the town default applies." : ""}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="deposit-percent" inputMode="numeric" className="h-10 w-24 rounded-input border border-line px-3" value={value} onChange={(e) => { setValue(e.target.value); setState("idle"); }} />
        <Button type="button" className="min-h-10 rounded-input px-3" disabled={!valid || state === "saving"}
 onClick={() => { setState("saving"); save({ depositPercent: n }).then(() => setState("saved"), () => setState("error")); }}>
          {state === "saving" ? "Saving…" : "Save"}
        </Button>
        {state === "saved" ? <span role="status" className="text-success">Saved. Applies to new requests.</span> : null}
        {state === "error" ? <span role="alert" className="text-danger">Could not save. Use a whole number from 0 to 100.</span> : null}
      </div>
    </div>
  );
}
