"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";

import { DashboardColumns } from "@/components/ui/dashboard";
import { Alert, btn, field, PageHeader, Pill, Section } from "@/components/ui/console-ui";
import { Loading, PageLoading } from "@/components/ui/loading";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { LoadOlder } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaAt, manilaDate, manilaToday, peso } from "@/lib/format";

import { PermitUpload } from "./permit-upload";
import { ResortCalendar } from "./resort-calendar";
import { ResortLocationForm } from "./resort-location-form";
import { ResortReviews } from "./resort-reviews";
import { StayOwnerTools } from "./stay-owner-tools";

export type ResortSection = "bookings" | "calendar" | "rooms" | "reviews" | "listing";

const PICKUP_STATUS: Record<string, string> = {
  offering: "Finding a TODA driver",
  accepted: "Driver on the way",
  in_progress: "On the way to you",
  completed: "Arrived",
  cancelled: "Cancelled",
};

const HEADERS: Record<ResortSection, { title: string; summary: string }> = {
  bookings: { title: "Bookings", summary: "Answer guest requests and inquiries, follow confirmed stays and TODA pick-ups." },
  calendar: { title: "Calendar", summary: "Booked, closed and free units per room and night. Close nights for repairs or private use." },
  rooms: { title: "Rooms & offers", summary: "Room types, rates, how many of each, and stay promotions." },
  reviews: { title: "Reviews", summary: "What guests wrote about their stay, and your public replies." },
  listing: { title: "Listing", summary: "What guests see, your map location, deposit and business permit." },
};

/** D-08: one page of the resort owner's dashboard (the overview lives in resort-overview.tsx). */
export function ResortConsole({ section }: { section: ResortSection }) {
  const d = useQuery(api.resorts.dashboard, { onDate: manilaToday() });
  if (d === undefined) return <PageLoading />;
  return (
    <div className="mx-auto max-w-[88rem] space-y-5">
      <PageHeader {...HEADERS[section]} />
      {section === "bookings" ? <BookingsPage d={d} /> : null}
      {section === "calendar" ? <ResortCalendar /> : null}
      {section === "reviews" ? <ResortReviews /> : null}
      {section === "rooms" ? <StayOwnerTools resort={d.resort} rooms={d.rooms} part="rooms" /> : null}
      {section === "listing" ? <ListingPage d={d} /> : null}
    </div>
  );
}

type Dashboard = FunctionReturnType<typeof api.resorts.dashboard>;

function ListingPage({ d }: { d: Dashboard }) {
  const tier = TIER_PILL[d.resort.tier];
  return (
    <>
      <Section title="Verification">
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2">
            <Pill tone={tier.tone}>{tier.label}</Pill> <span className="text-muted">{d.resort.rating} ★</span>
          </p>
          <p className="text-muted">
            {d.resort.permit?.status === "on_file" ? `Business permit on file until ${d.resort.permit.expiresOn ?? "?"}.` : d.resort.permit ? "Business permit in process: guests can only send inquiries." : "No business permit on file: guests can only send inquiries."}
          </p>
        </div>
        <PermitUpload />
      </Section>
      <StayOwnerTools resort={d.resort} rooms={d.rooms} part="listing" />
      <Section title="Location and deposit">
        <ResortLocationForm location={d.resort.location} />
        <DepositForm current={d.resort.depositPercent} />
      </Section>
    </>
  );
}

function BookingsPage({ d }: { d: Dashboard }) {
  const respond = useMutation(api.resorts.respond);
  const completeStay = useMutation(api.resorts.completeStay);
  const confirmedPage = usePaginatedQuery(api.resorts.confirmedStayPage, {}, { initialNumItems: 15 });
  const requestPickup = useMutation(api.resorts.requestPickup);
  const replyInquiry = useMutation(api.resorts.replyInquiry);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const today = manilaToday();

  const act = (id: string, fn: () => Promise<unknown>) => {
    setError(null);
    setPending(id);
    fn()
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setPending(null));
  };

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
      <DashboardColumns>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Section title="New requests and inquiries" count={open.length}>
            {open.length === 0 ? <p className="text-sm text-muted">Nothing new.</p> : null}
            <ul className="divide-y divide-line">
              {open.map((r) => (
                <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="min-w-0 flex-1 sm:min-w-56">
                    <b>{r.guestFirstName}</b> · {r.status === "inquiry" ? <Pill tone="primary">inquiry</Pill> : <>{r.roomName} · {r.checkIn} → {r.checkOut} ({r.nights} night{r.nights === 1 ? "" : "s"})</>}
                    {r.stayPrice ? <span className="block text-muted">{r.guests} guests · {peso(r.stayPrice.total)} total</span> : null}
                    {r.message ? <span className="block text-muted">“{r.message}”</span> : null}
                  </span>
                  {r.status === "requested" ? (
                    <span className="flex gap-2">
                      <button disabled={pending !== null} className={btn.outline} onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: false }))}>
                        Decline
                      </button>
                      <button disabled={pending !== null || r.checkIn < today} className={btn.primary} onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: true }))}>
                        Confirm
                      </button>
                    </span>
                  ) : (
                    <span className="flex w-full flex-wrap gap-2 md:w-auto">
                      <input
                        aria-label={`Reply to ${r.guestFirstName}`}
                        className={`${field} h-9 min-w-0 flex-1 sm:min-w-64`}
                        maxLength={1000}
                        placeholder="Reply to the guest"
                        value={replies[r._id] ?? ""}
                        onChange={(ev) => setReplies({ ...replies, [r._id]: ev.target.value })}
                      />
                      <button
                        disabled={pending !== null || !(replies[r._id] ?? "").trim()}
                        className={btn.primary}
                        onClick={() => act(r._id, () => replyInquiry({ resortBookingId: r._id, reply: replies[r._id] ?? "" }))}
                      >
                        Send reply
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Confirmed stays">
            {confirmedPage.status === "LoadingFirstPage" ? <Loading label="Loading confirmed stays…" /> : confirmedPage.results.length === 0 ? <p className="text-sm text-muted">No confirmed stays yet.</p> : null}
            <ul className="divide-y divide-line">
              {confirmedPage.results.map((r) => (
                <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="min-w-0 flex-1 sm:min-w-56">
                    <b>{r.guestFirstName}</b> · {r.roomName} · {r.checkIn} → {r.checkOut}
                    {r.depositPaid ? <span className="block text-xs text-success">Deposit paid online</span> : null}
                  </span>
                  {r.completedAt !== null ? (
                    <Pill tone="success">Completed</Pill>
                  ) : r.checkOut <= today ? (
                    <button disabled={pending !== null} className={btn.outline} onClick={() => act(r._id, () => completeStay({ resortBookingId: r._id }))}>
                      Mark completed
                    </button>
                  ) : r.pickupBookingId ? (
                    <Pill tone="success">Pick-up: {PICKUP_STATUS[r.pickupStatus ?? ""] ?? r.pickupStatus}</Pill>
                  ) : r.checkIn === today ? (
                    <button disabled={pending !== null} className={btn.soft} onClick={() => act(r._id, () => requestPickup({ resortBookingId: r._id }))}>
                      Request TODA pick-up
                    </button>
                  ) : (
                    <span className="text-xs text-muted">Pick-up can be requested on the check-in day ({r.checkIn}).</span>
                  )}
                </li>
              ))}
            </ul>
            <LoadOlder status={confirmedPage.status} onLoad={() => confirmedPage.loadMore(15)} label="Show older stays" />
            <p className="mt-3 text-xs text-muted">A pick-up goes to the next TODA driver in line, from the terminal to your resort. The booking fee is charged to your resort.</p>
          </Section>

          {declined.length > 0 ? (
            <Section title="Declined" count={declined.length}>
              <ul className="text-sm text-muted">
                {declined.map((r) => (
                  <li key={r._id}>
                    {r.guestFirstName} · {r.roomName} · {r.checkIn} → {r.checkOut}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
        <aside className="min-w-0 space-y-5">
          <Section title="Arrivals this week">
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
          <Section title="Active TODA pick-ups" count={activePickups.length}>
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

/** The place's own deposit for online bookings; Kadao adds only its flat booking fee. */
function DepositForm({ current }: { current: number | null }) {
  const save = useMutation(api.resorts.setDepositPercent);
  const [value, setValue] = useState(current === null ? "" : String(current));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const n = Number(value);
  const valid = value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 100;
  return (
    <div className="mt-4 rounded-input border border-line p-3 text-sm">
      <label className="block font-semibold text-ink" htmlFor="deposit-percent">Deposit for online bookings (%)</label>
      <p className="mb-2 text-xs text-muted">Guests pay this share of the stay online after you confirm, plus Kadao&apos;s booking fee; the rest at check-in. {current === null ? "Not set: the town default (30%) applies." : ""}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input id="deposit-percent" inputMode="numeric" className="h-10 w-24 rounded-input border border-line px-3" value={value} onChange={(e) => { setValue(e.target.value); setState("idle"); }} />
        <button type="button" className="min-h-10 rounded-input bg-primary px-3 font-bold text-white disabled:opacity-50" disabled={!valid || state === "saving"}
          onClick={() => { setState("saving"); save({ depositPercent: n }).then(() => setState("saved"), () => setState("error")); }}>
          {state === "saving" ? "Saving…" : "Save"}
        </button>
        {state === "saved" ? <span role="status" className="text-success">Saved. Applies to new requests.</span> : null}
        {state === "error" ? <span role="alert" className="text-danger">Could not save. Use a whole number from 0 to 100.</span> : null}
      </div>
    </div>
  );
}
