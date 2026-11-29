"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Alert, btn, field, PageHeader, Pill, Section } from "@/components/ui/console-ui";
import { TIER_PILL } from "@/features/resorts/tier-pill";
import { errorText } from "@/lib/errors";
import { manilaToday, peso } from "@/lib/format";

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

  if (d === undefined) return <p className="text-muted">Loading…</p>;
  const tier = TIER_PILL[d.resort.tier];
  const open = d.requests.filter((r) => r.status === "requested" || (r.status === "inquiry" && !r.reply));
  const confirmed = d.requests.filter((r) => r.status === "confirmed");
  const declined = d.requests.filter((r) => r.status === "declined");

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title={d.resort.name} summary="Guests request bookings in the Kadao app. Payment for the stay is between you and the guest." />
      {error ? <Alert>{error}</Alert> : null}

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

      <Section title="New requests and inquiries" count={open.length}>
        {open.length === 0 ? <p className="text-sm text-muted">Nothing new.</p> : null}
        <ul className="divide-y divide-line">
          {open.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-56 flex-1">
                <b>{r.guestFirstName}</b> · {r.status === "inquiry" ? <Pill tone="primary">inquiry</Pill> : <>{r.roomName} · {r.checkIn} → {r.checkOut} ({r.nights} night{r.nights === 1 ? "" : "s"})</>}
                {r.message ? <span className="block text-muted">“{r.message}”</span> : null}
              </span>
              {r.status === "requested" ? (
                <span className="flex gap-2">
                  <button disabled={pending !== null} className={btn.outline} onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: false }))}>
                    Decline
                  </button>
                  <button disabled={pending !== null} className={btn.primary} onClick={() => act(r._id, () => respond({ resortBookingId: r._id, confirm: true }))}>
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

      <Section title="Confirmed stays" count={confirmed.length}>
        {confirmed.length === 0 ? <p className="text-sm text-muted">No confirmed stays yet.</p> : null}
        <ul className="divide-y divide-line">
          {confirmed.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-56 flex-1">
                <b>{r.guestFirstName}</b> · {r.roomName} · {r.checkIn} → {r.checkOut}
              </span>
              {r.pickupBookingId ? (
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
  );
}
