"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { BedDouble, CalendarDays, CarFront, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { DashboardColumns, DashboardMetric } from "@/components/ui/dashboard";

import { Alert, btn, field, Pill, Section } from "@/components/ui/console-ui";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { errorText } from "@/lib/errors";
import { manilaAt, manilaDate, manilaToday, peso } from "@/lib/format";

import { LoadOlder } from "@/features/tourist/tourist-ui";
import { ResortLocationForm } from "./resort-location-form";

import { StayOwnerTools } from "./stay-owner-tools";
import { Loading, PageLoading } from "@/components/ui/loading";

const PICKUP_STATUS: Record<string, string> = {
  offering: "Finding a TODA driver",
  accepted: "Driver on the way",
  in_progress: "On the way to you",
  completed: "Arrived",
  cancelled: "Cancelled",
};

/** D-08: resort owner console — listing, rooms, requests, and TODA pick-ups for confirmed guests. */
export function ResortConsole() {
  const d = useQuery(api.resorts.dashboard, { onDate: manilaToday() });
  const respond = useMutation(api.resorts.respond);
  const completeStay = useMutation(api.resorts.completeStay);
  const confirmedPage = usePaginatedQuery(api.resorts.confirmedStayPage, {}, { initialNumItems: 15 });
  const requestPickup = useMutation(api.resorts.requestPickup);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const replyInquiry = useMutation(api.resorts.replyInquiry);
  const [replies, setReplies] = useState<Record<string, string>>({});

  const act = (id: string, fn: () => Promise<unknown>) => {
    setError(null);
    setPending(id);
    fn()
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setPending(null));
  };

  if (d === undefined) return <PageLoading />;
  const tier = TIER_PILL[d.resort.tier];
  const open = d.requests.filter((r) => r.status === "requested" || (r.status === "inquiry" && !r.reply));
  const confirmed = d.requests.filter((r) => r.status === "confirmed");
  const declined = d.requests.filter((r) => r.status === "declined");
  const activePickups = confirmed.filter((r) => r.pickupStatus && ["offering", "accepted", "in_progress"].includes(r.pickupStatus));
  const week = Array.from({ length: 7 }, (_, offset) => {
    const date = manilaDate(manilaAt(offset, 12));
    return { date, arrivals: confirmed.filter((stay) => stay.checkIn === date).length };
  });
  const metrics = [
    { title: "Room types", value: d.rooms.length, icon: BedDouble, tone: "bg-primary-soft text-primary" },
    { title: "Awaiting response", value: open.length, icon: CalendarDays, tone: "bg-accent/25 text-ink" },
    { title: "Active pickups", value: activePickups.length, icon: CarFront, tone: "bg-danger-soft text-danger" },
    { title: "Verification", value: tier.label, icon: ShieldCheck, tone: "bg-success-soft text-success" },
  ];

  return (
    <div className="mx-auto max-w-[88rem] space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{d.resort.name}</h1>
          <p className="mt-1 text-sm text-muted">Manage guest requests and coordinate TODA pickups.</p>
        </div>
        <a href="#guest-requests" className={btn.primary}>Review guest requests</a>
      </header>
      {error ? <Alert>{error}</Alert> : null}

      <section aria-label="Resort overview" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ title, value, icon: Icon, tone }) => (
          <DashboardMetric key={title} label={title} value={value} icon={<span className={`grid size-9 place-items-center rounded-xl ${tone}`}><Icon size={18} aria-hidden="true" /></span>} />
        ))}
      </section>

      <DashboardColumns>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Section title="Upcoming arrivals">
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
              {week.map(({ date, arrivals }) => (
                <li key={date} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <time dateTime={date} className="block font-semibold text-ink">
                    {new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date))}
                  </time>
                  <span className="text-muted">{arrivals} {arrivals === 1 ? "arrival" : "arrivals"}</span>
                </li>
              ))}
            </ol>
          </Section>

          <div className="grid gap-5 md:grid-cols-2">
            <Section title="Listing">
              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2">
                  <Pill tone={tier.tone}>{tier.label}</Pill> <span className="text-muted">{d.resort.rating} ★</span>
                </p>
                <p className="text-muted">{d.resort.description}</p>
                <p className="text-xs text-muted">
                  {d.resort.permit?.status === "on_file" ? `Business permit on file until ${d.resort.permit.expiresOn ?? "?"}.` : d.resort.permit ? "Business permit in process: guests can only send inquiries." : "No business permit on file: guests can only send inquiries."} Permit changes are recorded by the admin.
                </p>
              </div>
              <ResortLocationForm location={d.resort.location} />
              <DepositForm current={d.resort.depositPercent} />
            </Section>
            <Section title="Rooms" count={d.rooms.length}>
              <ul className="divide-y divide-line text-sm">
                {d.rooms.map((r) => (
                  <li key={r._id} className="flex justify-between py-2">
                    <span>
                      {r.name} <span className="text-xs text-muted">· up to {r.capacity}</span>
                    </span>
                    <b>{peso(r.nightlyRate)} / night</b>
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          <StayOwnerTools resort={d.resort} rooms={d.rooms} />

          <div id="guest-requests" className="scroll-mt-20">
          <Section title="New requests and inquiries" count={open.length}>
            {open.length === 0 ? <p className="text-sm text-muted">Nothing new.</p> : null}
            <ul className="divide-y divide-line">
              {open.map((r) => (
                <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="min-w-56 flex-1">
                    <b>{r.guestFirstName}</b> · {r.status === "inquiry" ? <Pill tone="primary">inquiry</Pill> : <>{r.roomName} · {r.checkIn} → {r.checkOut} ({r.nights} night{r.nights === 1 ? "" : "s"})</>}
                    {r.stayPrice && <span className="block text-muted">{r.guests} guests ? {peso(r.stayPrice.total)} total</span>}
                    {r.message ? <span className="block text-muted">“{r.message}”</span> : null}
                  </span>
                  {r.status === "requested" ? (
                    <span className="flex gap-2">
                      <button disabled={pending !== null} className={btn.outline} onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: false }))}>
                        Decline
                      </button>
                      <button disabled={pending !== null || r.checkIn < manilaToday()} className={btn.primary} onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: true }))}>
                        Confirm
                      </button>
                    </span>
                  ) : (
                    <span className="flex w-full gap-2 md:w-auto">
                      <input
                        aria-label={`Reply to ${r.guestFirstName}`}
                        className={`${field} h-9 min-w-64 flex-1`}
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
          </div>

          <Section title="Confirmed stays">
            {confirmedPage.status === "LoadingFirstPage" ? <Loading label="Loading confirmed stays…" /> : confirmedPage.results.length === 0 ? <p className="text-sm text-muted">No confirmed stays yet.</p> : null}
            <ul className="divide-y divide-line">
              {confirmedPage.results.map((r) => (
                <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="min-w-56 flex-1">
                    <b>{r.guestFirstName}</b> · {r.roomName} · {r.checkIn} → {r.checkOut}
                  </span>
                  {r.completedAt !== null ? (
                    <Pill tone="success">Completed</Pill>
                  ) : r.checkOut <= manilaToday() ? (
                    <button disabled={pending !== null} className={btn.outline} onClick={() => act(r._id, () => completeStay({ resortBookingId: r._id }))}>
                      Mark completed
                    </button>
                  ) : r.pickupBookingId ? (
                    <Pill tone="success">Pick-up: {PICKUP_STATUS[r.pickupStatus ?? ""] ?? r.pickupStatus}</Pill>
                  ) : r.checkIn === manilaToday() ? (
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
        <aside className="space-y-5">
          {activePickups.length > 0 ? (
            <Section title="Active TODA pickups" count={activePickups.length}>
              <ul className="divide-y divide-line">
                {activePickups.map((r) => (
                  <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span><b>{r.guestFirstName}</b> · {r.roomName}</span>
                    <Pill tone="primary">{PICKUP_STATUS[r.pickupStatus ?? ""]}</Pill>
                  </li>
                ))}
              </ul>
            </Section>
          ) : <Section title="Active TODA pickups"><p className="text-sm text-muted">No pickups are under way.</p></Section>}
        </aside>
      </DashboardColumns>
    </div>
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
      <div className="flex items-center gap-2">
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

