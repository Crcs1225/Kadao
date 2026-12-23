"use client";

import { ConsoleSetupGate } from "@/features/auth/console-readiness";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { formatPeso } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { Phone, Smartphone } from "lucide-react";
import { useState } from "react";

import { Section } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";
import { manilaToday } from "@/lib/format";
import { useVisibleServerClock } from "@/lib/use-visible-server-clock";
import { PageLoading } from "@/components/ui/loading";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Checkbox } from "@/components/ui/checkbox";

const pickupDateTime = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

type Board = NonNullable<ReturnType<typeof useQuery<typeof api.dispatch.board>>>;
type LineRow = Board["rideLine"][number];
type ActiveTrip = Board["onTrip"][number]["trip"];

function AssistedTripControls({ trip, onAction }: { trip: ActiveTrip; onAction: (fn: () => Promise<unknown>) => void }) {
  const startTrip = useMutation(api.dispatch.startTripForDriver);
  const endTrip = useMutation(api.dispatch.endTripForDriver);
  const cancelTrip = useMutation(api.dispatch.cancelTripForDriver);
  const confirm = useConfirm();
  const [tripCode, setTripCode] = useState("");
  const [cashReceived, setCashReceived] = useState(false);
  const [pending, setPending] = useState(false);
  const starting = trip.status === "accepted";
  // Sent with the confirmation: the server refuses it if the amount changed after it was shown.
  const cashOwed = trip.cashDue;
  const canSubmit = starting ? tripCode.trim().length > 0 : cashOwed === 0 || cashReceived;

  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || !canSubmit) return;
        setPending(true);
        onAction(async () => {
          try {
            const args = { bookingId: trip.bookingId, clientEventId: crypto.randomUUID() };
            if (starting) {
              const r = await startTrip({ ...args, tripCode });
              // A wrong code is returned (so the server can count it), not thrown.
              if (r) throw new ConvexError({ code: r.wrongTripCode.attemptsLeft > 0 ? "wrong_trip_code" : "trip_code_locked" });
            }
            else await endTrip({ ...args, cashReceived: cashOwed === 0 || cashReceived, cashShown: cashOwed });
          } finally {
            setPending(false);
          }
        });
      }}
    >
      {starting ? (
        <label className="grid gap-1 font-semibold">
          Tourist trip code
          <input
            type="text"
            autoCapitalize="characters"
            autoComplete="off"
            required
            value={tripCode}
            onChange={(event) => setTripCode(event.target.value)}
            className="w-36 rounded-input border border-line px-2 py-1"
          />
        </label>
      ) : cashOwed === 0 ? (
        <p className="py-1 text-muted">Paid in full online. No cash to collect.</p>
      ) : (
        <label className="flex items-center gap-2 py-1">
          <Checkbox required checked={cashReceived} onCheckedChange={(checked) => setCashReceived(checked === true)} />
          Driver received {formatPeso(cashOwed)} in cash
        </label>
      )}
      <button type="submit" disabled={pending || !canSubmit} className="rounded-input bg-primary px-3 py-1 font-bold text-white disabled:opacity-50">
        {starting ? "Start trip" : "Complete trip"}
      </button>
      {starting ? (
        <button
          type="button"
          disabled={pending}
          onClick={async () => {
            if (!(await confirm({ title: "The driver can't make this pickup?", body: "The trip goes to another driver and counts as a cancel for this driver.", confirmLabel: "Give the trip back", danger: true }))) return;
            setPending(true);
            onAction(() => cancelTrip({ bookingId: trip.bookingId }).finally(() => setPending(false)));
          }}
          className="rounded-input border border-line px-3 py-1 font-bold text-ink disabled:opacity-50"
        >
          Driver cancels
        </button>
      ) : null}
    </form>
  );
}

function OfferCell({ row, now, onAction }: { row: LineRow; now: number | null; onAction: (fn: () => Promise<unknown>) => void }) {
  const offer = row.offer!;
  const seconds = now === null ? null : Math.max(0, Math.ceil((offer.expiresAt - now) / 1000));
  const canRespond = seconds !== null && seconds > 0;
  const accept = useMutation(api.dispatch.acceptForDriver);
  const decline = useMutation(api.dispatch.declineForDriver);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${seconds !== null && seconds <= 10 ? "bg-danger-soft text-danger" : "bg-primary-soft text-primary"}`}>
        {seconds === null ? "Syncing timer…" : `${seconds}s`}
      </span>
      <span className="text-sm">
        {offer.pickup} → <b>{offer.destinationName}</b> · {formatPeso(offer.fare)}
      </span>
      {!row.hasSmartphone ? (
        <span className="flex items-center gap-1 text-xs font-semibold text-warning">
          <Phone size={12} /> Call the driver
        </span>
      ) : null}
      <span className="ml-auto flex gap-2">
        <button disabled={!canRespond} onClick={() => onAction(() => decline({ offerId: offer.offerId as Id<"offers"> }))} className="rounded-input border border-line px-3 py-1.5 text-sm font-semibold disabled:opacity-50">
          Declined
        </button>
        <button disabled={!canRespond} onClick={() => onAction(() => accept({ offerId: offer.offerId as Id<"offers"> }))} className="rounded-input bg-primary px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50">
          Accept for driver
        </button>
      </span>
    </div>
  );
}

/** D-06: live driver queue board with assisted mode. Updates in real time via Convex. */
export function DispatcherBoard() {
  return <ConsoleSetupGate><DispatcherBoardContent /></ConsoleSetupGate>;
}

function DispatcherBoardContent() {
  const board = useQuery(api.dispatch.board, { onDate: manilaToday() });
  const offerIds = [...(board?.rideLine ?? []), ...(board?.tourLine ?? [])]
    .flatMap((row) => row.offer ? [row.offer.offerId] : [])
    .join(",");
  const now = useVisibleServerClock(offerIds);
  const checkIn = useMutation(api.dispatch.dispatcherCheckIn);
  const checkOut = useMutation(api.dispatch.dispatcherCheckOut);
  const [error, setError] = useState<string | null>(null);

  const act = (fn: () => Promise<unknown>) => {
    setError(null);
    fn().catch((e: unknown) => setError(errorText(e)));
  };

  if (board === undefined) return <PageLoading label="Loading drivers…" />;

  const line = (rows: LineRow[], rotation: string) =>
    rows.length === 0 ? (
      <p className="text-sm text-muted">No drivers online for {rotation}s.</p>
    ) : (
      <ol className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.driverId} className="flex flex-wrap items-center gap-3 py-3">
            <span className="w-8 text-lg font-extrabold text-primary">#{r.position}</span>
            <div className="min-w-44">
              <p className="font-bold text-ink">{r.name}</p>
              <p className="flex items-center gap-1 text-xs text-muted">
                {r.plate} · {r.skipsLeft} free skips {r.hasSmartphone ? <Smartphone size={12} /> : <span className="font-semibold text-warning">· no smartphone</span>}
              </p>
            </div>
            <div className="flex-1">
              {r.offer ? (
                <OfferCell row={r} now={now} onAction={act} />
              ) : rotation === "ride" ? (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-muted">Waiting for a booking</span>
                  <button onClick={() => act(() => checkOut({ driverId: r.driverId as Id<"drivers"> }))} className="ml-auto min-h-11 px-2 text-sm font-semibold text-muted hover:text-danger md:min-h-0">
                    Set offline
                  </button>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    );

  return (
    <div className="max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">Dispatcher</h1>
        <p className="text-sm text-muted">
          Online drivers in turn. Offers last {board.acceptWindowSeconds} s; {board.freeSkipsPerDay} free skips per driver per day. Booked rides are offered to every fitting driver, online or not.
        </p>
      </header>
      {error ? <p role="alert" className="rounded-input bg-danger-soft p-3 text-sm text-danger">{error}</p> : null}

      <Section title="Unassigned bookings" count={board.openBookings.length}>
        {board.openBookings.length === 0 ? (
          <p className="text-sm text-muted">No open bookings.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {board.openBookings.map((b) => (
              <li key={b.bookingId}>
                {b.touristFirstName}: {b.pickup} → <b>{b.destinationName}</b> · {formatPeso(b.fare)} {b.prepaid ? "paid online" : "cash"} ({b.kind})
                {b.dispatchScheduled && b.pickupAt !== null ? <span className="text-muted"> · Scheduled for {pickupDateTime.format(b.pickupAt)}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Online for rides" count={board.rideLine.length}>
        {line(board.rideLine, "ride")}
      </Section>
      <Section title="Online for tours" count={board.tourLine.length}>
        {line(board.tourLine, "tour")}
      </Section>

      <div className="grid gap-5 md:grid-cols-2">
        <Section title="On a trip" count={board.onTrip.length}>
          <ul className="space-y-2 text-sm">
            {board.onTrip.map((d) => (
              <li key={d.driverId}>
                <b>{d.name}</b> ({d.plate}) · {d.trip.status === "in_progress" ? "on trip to" : "picking up for"} {d.trip.destinationName}
                {d.suspended ? <span className="ml-2 rounded-full bg-danger-soft px-2 text-xs font-semibold text-danger">suspended · finish this trip here</span> : null}
                {d.assisted ? <AssistedTripControls key={d.trip.status} trip={d.trip} onAction={act} /> : null}
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Offline" count={board.offDuty.length}>
          <ul className="divide-y divide-line">
            {board.offDuty.map((d) => (
              <li key={d.driverId} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1">
                  <b>{d.name}</b> · {d.plate} {!d.hasSmartphone ? <span className="text-warning">· no smartphone</span> : null}
                </span>
                <button onClick={() => act(() => checkIn({ driverId: d.driverId as Id<"drivers"> }))} className="min-h-11 shrink-0 rounded-input bg-primary-soft px-3 py-1 font-semibold text-primary md:min-h-0">
                  Set online
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
