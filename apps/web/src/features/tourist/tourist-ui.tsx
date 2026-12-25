import { type RideStatus, rideWords, type StayStatus, stayWords } from "@kadao/core";
import { Info } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Pill } from "@/components/ui/console-ui";
import { manilaToday, pesoExact } from "@/lib/format";
import { useAutoLoad } from "@/components/ui/auto-load";
import { Spinner } from "@/components/ui/spinner";

/** Shared look of the tourist area: glass cards on cream, pill buttons, booking status labels. */

export const card = "rounded-[2rem] border border-white/60 bg-white/80 p-6 shadow-soft";

/** Class names of the tourist area's larger shadcn/ui buttons, for links. Real buttons use <Button size="lg">. */
export const button = {
  primary: buttonVariants({ size: "lg" }),
  outline: buttonVariants({ variant: "outline", size: "lg" }),
  danger: buttonVariants({ variant: "destructive", size: "lg" }),
};

/** The tourist area's rounder fields (shadcn/ui Input with this class). */
export const input = "min-h-11 w-full rounded-2xl border border-line bg-white px-4 text-sm text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-primary/20";

/** Status of a booking as the tourist sees it (a paid ride waiting for its pickup time is "scheduled"). */
export const statusKey = (b: { status: RideStatus; dispatchScheduled: boolean }) => (b.dispatchScheduled ? "scheduled" : b.status);
export const ACTIVE = new Set(["pending_payment", "offering", "accepted", "in_progress"]);

export function StatusPill({ status }: { status: RideStatus | "scheduled" }) {
  const s = rideWords(status === "scheduled" ? { status: "offering", scheduled: true } : { status });
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

/** A stay's status, the same words as in My bookings. */
export function StayPill({ stay }: { stay: { status: StayStatus; checkIn: string; checkOut: string; completedAt: number | null; reply: string | null; depositDue: boolean; closed: { by: string } | null } }) {
  const s = stayWords({ ...stay, done: stay.completedAt !== null, answered: stay.reply !== null, closedBy: stay.closed?.by }, manilaToday());
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export function PageTitle({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-8">
      <div className="min-w-0">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{title}</h1>
        {children ? <p className="mt-2 max-w-2xl text-muted">{children}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** "Load more" for paginated lists: loads on its own as the list scrolls near its end; the button stays as a fallback. */
export function LoadOlder({
  status, onLoad, label,
}: {
  status: "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";
  onLoad: () => void;
  label: string;
}) {
  const ref = useAutoLoad(status, onLoad);
  if (status !== "CanLoadMore" && status !== "LoadingMore") return null;
  return (
    <div ref={ref} className="mt-4 flex justify-center">
      <Button variant="outline" size="lg" disabled={status === "LoadingMore"} onClick={onLoad}>
        {status === "LoadingMore" ? <><Spinner />Loading…</> : label}
      </Button>
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <Alert variant="destructive" className="rounded-2xl">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

function Row({ label, hint, value, strong }: { label: string; hint?: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <div>
        <p className={strong ? "font-bold text-ink" : "text-sm font-medium text-muted"}>{label}</p>
        {hint ? <p className="text-xs text-faint">{hint}</p> : null}
      </div>
      <p className={strong ? "text-xl font-extrabold text-primary" : "text-sm font-semibold text-ink"}>{value}</p>
    </div>
  );
}

/** The money rule made visible: a private ride is paid in full online; older rides and tours pay the fare in cash. Amounts come from the server quote. */
export function FareBreakdown({
  fare,
  bookingFee,
  total,
  deposit = 0,
  creditApplied = 0,
  overtime = 0,
  kind = "ride",
  note = true,
  prepaid = false,
}: {
  fare: number;
  bookingFee: number;
  total: number;
  deposit?: number;
  creditApplied?: number;
  overtime?: number;
  kind?: "ride" | "tour";
  note?: boolean;
  /** Private charter (2026-12-07): the fare is paid online with the fee, before the ride. */
  prepaid?: boolean;
}) {
  return (
    <div>
      <Row label={kind === "tour" ? "Tour package" : prepaid ? "Ride fare" : "Fare"} hint={prepaid ? "Paid online now; Kadao pays your driver" : "Cash to the driver after the trip"} value={pesoExact(fare)} />
      {overtime > 0 ? <Row label={prepaid ? "Extras (confirmed)" : "Extra time (confirmed)"} hint="Cash to the driver" value={pesoExact(overtime)} /> : null}
      <Row label={kind === "tour" ? "Tour service fee" : "Booking fee"} hint="Paid online (GCash or Maya)" value={pesoExact(bookingFee)} />
      {deposit > 0 ? <Row label="Deposit" value={pesoExact(deposit)} /> : null}
      {creditApplied > 0 ? <Row label="Credit applied" value={`−${pesoExact(creditApplied)}`} /> : null}
      <div className="my-2 border-t border-line" />
      <Row label={creditApplied > 0 ? "Total after credit" : "Total"} value={pesoExact(total + overtime - creditApplied)} strong />
      {note ? (
        <p className="mt-3 flex gap-2 rounded-2xl bg-primary-soft p-3 text-xs text-primary">
          <Info size={16} className="shrink-0" aria-hidden /> {prepaid ? "Kadao's set price, paid online before the ride. The ride is private: your driver takes no other passengers." : "Pay the booking fee online and the fare in cash to your driver."}
        </p>
      ) : null}
    </div>
  );
}
