"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, CheckCircle2, CreditCard, Flag, Search, Share2, ShieldCheck, Star, XCircle } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { TripQr } from "@/components/trip-qr";
import { errorText } from "@/lib/errors";
import { manilaDateTime, pesoExact } from "@/lib/format";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ContactButtons } from "@/components/ui/contact-buttons";

import { DriverPhoto } from "./driver-photo";
import { LateDriverCard } from "./late-driver-card";
import { TripTrackingCard } from "./trip-tracking-card";
import { shareSos } from "./sos";
import { button, card, ErrorNote, FareBreakdown, StatusPill, statusKey } from "./tourist-ui";
import { PageLoading } from "@/components/ui/loading";
import { ChatToggle } from "@/features/chat/chat-panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

const HERO: Record<string, { icon: typeof Search; tone: string; title: string; body: string }> = {
  pending_payment: { icon: CreditCard, tone: "text-warning", title: "Waiting for payment", body: "Pay to send your ride to drivers." },
  offering: { icon: Search, tone: "text-primary", title: "Finding your driver", body: "Your trip is offered to drivers in turn. You get a notification when one accepts." },
  booked: { icon: Search, tone: "text-primary", title: "Finding your driver", body: "We are asking drivers for your ride now. You get a notification when one accepts, and a full refund if nobody can take it." },
  confirmed: { icon: CheckCircle2, tone: "text-success", title: "Driver assigned", body: "Your driver picks you up at the time below. Show your ride QR to start." },
  scheduled: { icon: CheckCircle2, tone: "text-success", title: "Ride scheduled", body: "We'll find your driver before your pickup time." },
  accepted: { icon: CheckCircle2, tone: "text-success", title: "Driver assigned", body: "Your driver is on the way. Show your ride QR to start." },
  arrived: { icon: CheckCircle2, tone: "text-success", title: "Your driver has arrived", body: "Show your ride QR to start." },
  in_progress: { icon: CheckCircle2, tone: "text-primary", title: "On your trip", body: "Enjoy Bolinao! Use SOS if you need help." },
  completed: { icon: CheckCircle2, tone: "text-success", title: "Done", body: "Thanks for riding with Kadao." },
  cancelled: { icon: XCircle, tone: "text-faint", title: "Booking cancelled", body: "Anything you paid went back to how you paid it, or to your Kadao credit if you chose that." },
  no_show: { icon: XCircle, tone: "text-danger", title: "Marked as no-show", body: "Contact the Kadao admin if this is wrong." },
};

/** One booking, live: status, driver, trip code, payment, overtime, SOS, rating and report. */
export function BookingDetailPage() {
  const { bookingId } = useParams<{ bookingId: Id<"bookings"> }>();
  const booking = useQuery(api.bookings.get, { bookingId });
  const cancel = useMutation(api.bookings.cancel);
  const askOtherDriver = useMutation(api.bookings.askOtherDriver);
  const [changing, setChanging] = useState(false);
  const logSos = useMutation(api.safety.logSos);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const [refundToCredit, setRefundToCredit] = useState(false);
  const confirm = useConfirm();
  const [sos, setSos] = useState<{ pending: boolean; note: string | null }>({ pending: false, note: null });

  if (booking === undefined) return <PageLoading />;

  const key = statusKey(booking);
  // A ride booked ahead: the driver is confirmed first and only on the way near the pickup time.
  const ahead = booking.charter !== null && booking.pickupAt !== null && booking.pickupAt - openedAt > 60 * 60_000;
  const hero = HERO[key === "offering" && booking.charter ? "booked" : key === "accepted" && booking.arrivedAt !== null ? "arrived" : key === "accepted" && ahead ? "confirmed" : key] ?? HERO.offering!;
  const charterCancel = booking.charterCancel;
  const canCancel = booking.status === "pending_payment" || booking.status === "offering" || charterCancel !== null;
  const onTrip = booking.status === "accepted" || booking.status === "in_progress";

  async function onCancel() {
    setCancelling(true);
    setMessage(null);
    try {
      const r = await cancel({ bookingId, refundTo: refundToCredit ? "credit" : "method" });
      setMessage(r.message ? `Cancelled. ${r.message}` : "Booking cancelled.");
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setCancelling(false);
    }
  }

  /** The one free switch to a different driver (booked rides, until 24 hours before pickup). */
  async function onOtherDriver() {
    if (!(await confirm({ title: "Ask for a different driver?", body: "Your driver is told, it is not held against them, and we find you another driver. You can do this once for this ride.", confirmLabel: "Find another driver" }))) return;
    setChanging(true);
    setMessage(null);
    try {
      await askOtherDriver({ bookingId });
      setMessage("We are finding you another driver. What you paid stays the same.");
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setChanging(false);
    }
  }

  async function onSos() {
    if (!booking) return;
    setSos({ pending: true, note: null });
    try {
      const how = await shareSos(
        { driverName: booking.driver?.name, plate: booking.driver?.plate, vehicle: booking.driver?.vehicleDescription, tripCode: booking.tripCode, destination: booking.destinationName },
        ({ lat, lng }) => logSos({ bookingId, lat, lng }),
      );
      setSos({ pending: false, note: how === "copied" ? "Your SOS message with your location was copied. Paste it into a text or chat now." : null });
    } catch {
      setSos({ pending: false, note: "Could not share from this browser. Call 911, or send your location from your maps app." });
    }
  }

  return (
    <div className="min-w-0">
      <Link href="/dashboard/bookings" className="mb-6 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-primary">
        <ArrowLeft size={18} aria-hidden /> My bookings
      </Link>

      <div className="grid items-start gap-6 xl:grid-cols-5">
        <div className="min-w-0 space-y-6 xl:col-span-3">
          <section className={`${card} flex flex-wrap items-start gap-4`}>
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary-soft">
              <hero.icon size={36} className={hero.tone} aria-hidden />
            </span>
            <div className="min-w-0 flex-1 basis-44">
              <h1 className="text-2xl font-extrabold tracking-tight text-ink">{hero.title}</h1>
              <p className="mt-1 text-sm text-muted">{hero.body}</p>
              <div className="mt-3"><StatusPill status={key} /></div>
            </div>
          </section>

          {onTrip && !(booking.status === "accepted" && ahead) && <TripTrackingCard key={bookingId} bookingId={bookingId} />}

          {booking.status === "accepted" && booking.arrivedAt !== null ? (
            <section role="status" className={`${card} border-success bg-success-soft`}>
              <p className="flex items-center gap-2 text-lg font-extrabold text-ink"><CheckCircle2 size={20} className="text-success" aria-hidden /> Your driver has arrived</p>
              <p className="mt-1 text-sm text-ink">{booking.driver?.name.split(/\s+/)[0] ?? "Your driver"} is waiting at {booking.pickup} since {manilaDateTime(booking.arrivedAt)}. Show your ride QR to start the ride.</p>
            </section>
          ) : null}

          {booking.driver ? (
            <section className={`${card} space-y-3`}>
            <div className="flex items-center gap-4">
              <DriverPhoto driver={booking.driver} />
              <div className="flex-1">
                <p className="text-lg font-bold text-ink">{booking.driver.name}</p>
                <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">
                  <ShieldCheck size={12} aria-hidden /> Kadao verified
                </p>
                <p className="mt-1 text-sm text-muted">
                  {booking.driver.vehicleDescription} · {booking.driver.plate}
                </p>
              </div>
              {booking.driver.tripCount > 0 ? (
                <p className="text-right text-sm font-bold text-ink">
                  <Star size={14} className="mr-1 inline fill-star text-star" aria-hidden />
                  {booking.driver.rating.toFixed(1)}
                  <span className="block text-xs font-normal text-muted">{booking.driver.tripCount} trips</span>
                </p>
              ) : null}
            </div>
            {onTrip ? <ContactButtons phone={booking.driver.phone} who={booking.driver.name.split(/\s+/)[0] ?? "your driver"} /> : null}
            {booking.status !== "cancelled" ? <div className="mt-3"><ChatToggle thread={{ kind: "ride", id: bookingId }} label={`Message ${booking.driver.name.split(/\s+/)[0] ?? "your driver"}`} /></div> : null}
            </section>
          ) : null}

          {booking.status === "accepted" && booking.driverLateAt !== null ? <LateDriverCard bookingId={bookingId} lateAt={booking.driverLateAt} arrived={booking.arrivedAt !== null} /> : null}

          <section className={`${card} text-center`}>
            <p className="text-xs font-bold uppercase tracking-widest text-muted">Ride QR · show this to your driver</p>
            <p className="mt-2 font-mono text-4xl font-extrabold tracking-[0.2em] text-primary">{booking.tripCode}</p>
            {(booking.status === "accepted" || booking.status === "in_progress") && booking.driver ? (
              <div className="mt-4 flex flex-col items-center gap-2">
                <TripQr code={booking.tripCode} secret={booking.qrSecret} />
                <p className="text-xs text-muted">{booking.status === "in_progress" ? "At drop-off, let your driver scan this again to end the trip." : "Your driver scans this to start the trip, and again at drop-off."}</p>
              </div>
            ) : booking.status === "offering" ? <p className="mt-3 text-xs text-muted">Your QR appears here once a driver accepts. The driver scans it at pickup and again at drop-off.</p> : null}
          </section>

          {booking.overtime?.status === "proposed" && booking.status === "in_progress" ? (
            <OvertimeCard key={booking.overtime.proposedAt} bookingId={bookingId} overtime={booking.overtime} cutoff={booking.tour?.cutoffTime ?? ""} />
          ) : null}
          {booking.extras?.status === "proposed" && booking.status === "in_progress" ? (
            <ExtrasCard key={booking.extras.proposedAt} bookingId={bookingId} extras={booking.extras} />
          ) : null}

          {onTrip ? (
            <section className="rounded-[2rem] border border-danger/20 bg-danger-soft p-6">
              <Button type="button" disabled={sos.pending} onClick={() => void onSos()} variant="destructive" size="lg" className="w-full">
                <Share2 size={18} aria-hidden /> {sos.pending ? "Getting your location…" : "SOS · share my location"}
              </Button>
              <p className="mt-3 text-center text-sm text-ink">
                In an emergency call <a href="tel:911" className="font-bold text-danger underline">911</a>.
              </p>
              {sos.note ? <p className="mt-3 text-center text-sm font-semibold text-ink">{sos.note}</p> : null}
            </section>
          ) : null}

          {booking.status === "completed" && booking.driver ? <RateTrip bookingId={bookingId} driverName={booking.driver.name} /> : null}
        </div>

        <aside className="space-y-6 xl:col-span-2">
          <section className={card}>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs font-bold uppercase tracking-widest text-muted">Pickup</dt>
                <dd className="font-semibold text-ink">{booking.pickup}</dd>
              </div>
              {booking.pickupAt !== null ? (
                <div>
                  <dt className="text-xs font-bold uppercase tracking-widest text-muted">Pickup time</dt>
                  <dd className="font-semibold text-ink">{manilaDateTime(booking.pickupAt)} (Manila time)</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs font-bold uppercase tracking-widest text-muted">{booking.kind === "tour" ? "Tour" : "Destination"}</dt>
                <dd className="font-semibold text-ink">{booking.destinationName}</dd>
              </div>
              {booking.route ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-bold uppercase tracking-widest text-muted">Suggested route</dt>
                  <dd className="font-semibold text-ink">{booking.route.stops.join(" → ")}</dd>
                </div>
              ) : null}
              {booking.tour ? (
                <div>
                  <dt className="text-xs font-bold uppercase tracking-widest text-muted">Back by</dt>
                  <dd className="font-semibold text-ink">{booking.tour.cutoffTime}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className={card}>
            <FareBreakdown
              kind={booking.kind}
              fare={booking.quote.fare}
              bookingFee={booking.quote.bookingFee}
              total={booking.quote.total}
              overtime={(booking.overtime?.status === "confirmed" ? booking.overtime.amount : 0) + (booking.extras?.status === "confirmed" ? booking.extras.amount : 0)}
              prepaid={booking.quote.prepaid === true}
              note={false}
 />
            {booking.payment && booking.status !== "cancelled" ? (
              <Link href={`/dashboard/bookings/${bookingId}/receipt`} className={`${button.outline} mt-4`}>View receipt</Link>
            ) : null}
            {booking.payment && booking.status !== "cancelled" ? (
              <p className="mt-3 flex items-center gap-2 rounded-2xl bg-success-soft p-3 text-xs text-success">
                <CreditCard size={16} className="shrink-0" aria-hidden />
                {booking.payment.method === "resort"
                  ? "Pick-up booked and paid by your resort"
                  : `${booking.quote.prepaid ? "Paid in full" : "Booking fee paid"}${booking.payment.method === "credit" ? " with credit" : ` via ${booking.payment.method === "gcash" ? "GCash" : "Maya"}`}`}{" "}
                · Ref {booking.payment.reference}
              </p>
            ) : null}
          </section>

          {canCancel ? (
            <section className={`${card} space-y-3`}>
              {booking.status === "pending_payment" ? (
                <Link href={`/dashboard/checkout/${bookingId}`} className={`${button.primary} w-full`}>
                  {booking.quote.prepaid ? `Pay ${pesoExact(booking.quote.total)}` : `Pay ${pesoExact(booking.quote.bookingFee + booking.quote.deposit)} booking fee`}
                </Link>
              ) : null}
              {booking.otherDriver?.allowed ? (
                <div className="space-y-2">
                  <Button type="button" disabled={changing} onClick={() => void onOtherDriver()} variant="outline" size="lg" className="w-full">
                    {changing ? "Asking…" : "Ask for a different driver"}
                  </Button>
                  <p className="text-xs text-muted">Free, once, until {manilaDateTime(booking.otherDriver.until)}.</p>
                </div>
              ) : null}
              {charterCancel ? (
                <p className="text-sm text-muted">
                  {charterCancel.late
                    ? "Your driver is late, so cancelling is free: you get everything back."
                    : charterCancel.free
                    ? `Free cancellation until ${manilaDateTime(charterCancel.freeUntil)}: you get everything back.`
                    : `Cancelling now: your driver keeps ${pesoExact(charterCancel.driverFee)} for the time they kept free and Kadao keeps its ${pesoExact(charterCancel.kadaoKeeps)} fee. The rest goes back to you.`}
                </p>
              ) : null}
              {(booking.status === "offering" || charterCancel) && (booking.payment?.method === "gcash" || booking.payment?.method === "maya") ? (
                <label className="flex items-start gap-2 text-sm text-muted">
                  <Checkbox className="mt-1" checked={refundToCredit} onCheckedChange={(checked) => setRefundToCredit(checked === true)} />
                  <span>If I cancel, keep the refund as Kadao credit instead of sending it back to my {booking.payment.method === "maya" ? "Maya" : "GCash"}.</span>
                </label>
              ) : null}
              <Button type="button" disabled={cancelling} onClick={async () => {
                if (charterCancel && !charterCancel.free && !(await confirm({ title: "Cancel this ride?", body: `${pesoExact(charterCancel.kept)} is kept (driver and Kadao fee); the rest is refunded.`, confirmLabel: "Cancel ride", danger: true }))) return;
                void onCancel();
              }} variant="outline" size="lg" className="w-full">
                {cancelling ? "Cancelling…" : "Cancel booking"}
              </Button>
              {message ? <p className="text-sm text-muted">{message}</p> : null}
            </section>
          ) : message ? (
            <p className="text-sm text-muted">{message}</p>
          ) : null}

          {booking.myReports.map((report) => (
            <section key={report.category} aria-label="Your report" className="rounded-2xl border border-line bg-white p-4 text-sm">
              <p className="font-bold text-ink">Your report: {report.categoryLabel}</p>
              <p className="mt-1 text-muted">{report.status === "open" ? "Kadao is looking into it. You will get a notification when it is reviewed." : report.reply ?? "Kadao reviewed your report and closed it."}</p>
            </section>
          ))}
          {booking.canReport ? (
            <Link href={`/dashboard/bookings/${bookingId}/report`} className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-muted hover:text-danger">
              <Flag size={14} aria-hidden /> {booking.myReports.length > 0 ? "Report another problem" : "Report a problem"}
            </Link>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

/** Charter extras the driver asked for: nothing is owed unless the tourist confirms this exact amount. */
function ExtrasCard({ bookingId, extras }: { bookingId: Id<"bookings">; extras: { waitingMinutes: number; overtimeMinutes: number; extraKm: number; amount: number; proposedAt: number } }) {
  const respond = useMutation(api.charterExtras.respond);
  const [pending, setPending] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const what = [
    extras.waitingMinutes > 0 ? `${extras.waitingMinutes} min of waiting past the free time` : null,
    extras.overtimeMinutes > 0 ? `${extras.overtimeMinutes} min past your package` : null,
    extras.extraKm > 0 ? `${extras.extraKm} km past the included distance` : null,
  ].filter(Boolean).join(", ");
  const answer = (accept: boolean) => {
    setPending(accept ? "yes" : "no");
    setError(null);
    respond({ bookingId, proposedAt: extras.proposedAt, accept })
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setPending(null));
  };
  return (
    <section className="rounded-[2rem] border-2 border-warning/40 bg-warning-soft p-6">
      <p className="text-xs font-bold uppercase tracking-widest text-warning">Your driver asks for extras</p>
      <p className="mt-2 font-semibold text-ink">{what}</p>
      <p className="mt-1 text-2xl font-extrabold text-primary">
        {pesoExact(extras.amount)} <span className="text-sm font-normal text-muted">cash to your driver</span>
      </p>
      <p className="mt-1 text-xs text-muted">At the rates shown when you booked, per started hour or km. If you decline, nothing is added.</p>
      {error ? <div className="mt-3"><ErrorNote>{error}</ErrorNote></div> : null}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button type="button" disabled={pending !== null} onClick={() => answer(false)} variant="outline" size="lg">{pending === "no" ? "…" : "Decline"}</Button>
        <Button type="button" disabled={pending !== null} onClick={() => answer(true)} size="lg">{pending === "yes" ? "…" : "Confirm"}</Button>
      </div>
    </section>
  );
}

/** D-07: the driver asked for time past the cutoff. Nothing is charged unless the tourist confirms this exact proposal. */
function OvertimeCard({ bookingId, overtime, cutoff }: { bookingId: Id<"bookings">; overtime: { minutesPastCutoff: number; extraStop: string | null; amount: number; proposedAt: number }; cutoff: string }) {
  const respond = useMutation(api.tours.respondOvertime);
  const [pending, setPending] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setPending(accept ? "yes" : "no");
    setError(null);
    respond({ bookingId, proposedAt: overtime.proposedAt, accept })
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setPending(null));
  };
  return (
    <section className="rounded-[2rem] border-2 border-warning/40 bg-warning-soft p-6">
      <p className="text-xs font-bold uppercase tracking-widest text-warning">Your driver asks for extra time</p>
      <p className="mt-2 font-semibold text-ink">
        {overtime.minutesPastCutoff} min past the {cutoff} cutoff{overtime.extraStop ? `, with a stop at ${overtime.extraStop}` : ""}
      </p>
      <p className="mt-1 text-2xl font-extrabold text-primary">
        {pesoExact(overtime.amount)} <span className="text-sm font-normal text-muted">cash to your driver</span>
      </p>
      <p className="mt-1 text-xs text-muted">Per started hour plus the return fee for far spots. If you decline, nothing is added.</p>
      {error ? <div className="mt-3"><ErrorNote>{error}</ErrorNote></div> : null}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button type="button" disabled={pending !== null} onClick={() => answer(false)} variant="outline" size="lg">
          {pending === "no" ? "…" : "Decline"}
        </Button>
        <Button type="button" disabled={pending !== null} onClick={() => answer(true)} size="lg">
          {pending === "yes" ? "…" : "Confirm"}
        </Button>
      </div>
    </section>
  );
}

/** D-12: rate a completed trip once. Tips are cash only. */
function RateTrip({ bookingId, driverName }: { bookingId: Id<"bookings">; driverName: string }) {
  const existing = useQuery(api.reviews.forBooking, { bookingId });
  const create = useMutation(api.reviews.create);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (existing === undefined) return null;
  if (existing) {
    return (
      <section className={`${card} text-center`}>
        <p className="text-xs font-bold uppercase tracking-widest text-muted">You rated this trip</p>
        <Stars value={existing.rating} />
      </section>
    );
  }
  return (
    <section className={card}>
      <h2 className="font-bold text-ink">How was your ride with {driverName.split(" ")[0]}?</h2>
      <div className="mt-3">
        <Stars value={rating} onChange={setRating} />
      </div>
      <label className="mt-4 block">
        <span className="sr-only">Comment (optional)</span>
        <Textarea value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Anything to add? (optional)" className={`min-h-11 rounded-2xl px-4 min-h-24 py-3`} />
      </label>
      <p className="mt-2 text-xs text-faint">Tips are given in cash to your driver.</p>
      {error ? <div className="mt-3"><ErrorNote>{error}</ErrorNote></div> : null}
      <Button type="button"
        disabled={rating === 0 || pending}
        onClick={() => {
          setPending(true);
          setError(null);
          create({ bookingId, rating, comment })
            .catch((e: unknown) => setError(errorText(e)))
            .finally(() => setPending(false));
        }}
        size="lg" className="mt-4"
 >
        {pending ? "Sending…" : "Send rating"}
      </Button>
    </section>
  );
}

function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  return (
    <div className="flex justify-center gap-2" role={onChange ? "radiogroup" : undefined} aria-label={onChange ? "Rating" : `${value} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button key={n} type="button" role="radio" aria-checked={n === value} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => onChange(n)} className="flex size-11 items-center justify-center">
            <Star size={30} className={n <= value ? "fill-star text-star" : "text-star"} aria-hidden />
          </button>
        ) : (
          <Star key={n} size={26} className={n <= value ? "fill-star text-star" : "text-star"} aria-hidden />
        ),
      )}
    </div>
  );
}
