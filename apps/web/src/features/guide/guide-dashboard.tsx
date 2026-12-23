"use client";

import { dayText, parseOptionalPesos, parsePesos } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { BadgeCheck, CalendarDays, Clock3, MessageSquareReply, Star, Users } from "lucide-react";
import { useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { CancelWithReason } from "@/components/ui/cancel-with-reason";
import { DashboardColumns } from "@/components/ui/dashboard";
import { ShareListingCard } from "@/features/business/share-listing-card";
import { VerificationChecklist } from "@/features/business/verification-checklist";
import { PartnerTrafficCard } from "@/features/business/partner-traffic-card";
import { TrustPapersCard } from "@/features/business/trust-papers-card";

import { button, card, ErrorNote } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";
import { PageLoading } from "@/components/ui/loading";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CheckInScanButton } from "@/features/check-in/check-in-scanner";
import { needsCheckInScan } from "@kadao/core";

type Dashboard = NonNullable<ReturnType<typeof useQuery<typeof api.guides.dashboard>>>;
type Booking = Dashboard["requests"][number];

const toPesos = (c: number | null) => (c === null ? "" : String(c / 100));
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const requestLabel = (b: Pick<Booking, "request">) => (b.request.kind === "fullDay" ? "Full-day package" : `${b.request.hours} h guiding${b.request.photoAddOn ? " + photographer" : ""}`);

/** Superdesign "Kadao Guide Dashboard" on real data: certificate, availability, rates, requests, tours and reviews. */
export function GuideDashboard() {
  const today = manilaToday();
  const d = useQuery(api.guides.dashboard, { onDate: today });
  const [error, setError] = useState<string | null>(null);
  const setVisible = useMutation(api.guides.setVisible);

  if (d === undefined) return <PageLoading />;
  if (d === null) return <p role="status" className="rounded-card bg-white p-6 text-ink">No guide profile is linked to this account yet. Contact the Kadao administrator to finish setup.</p>;

  const statusNote =
    d.status === "pending"
      ? "The admin is checking your profile. Tourists will see you once it is approved."
      : d.status === "suspended"
        ? "Your profile is paused by the admin. Contact the Kadao admin or the LGU tourism office."
        : d.status === "rejected"
          ? "Your application was not approved. Contact the LGU tourism office."
          : !d.visible
            ? "You are paused: tourists cannot see or book you."
            : "Tourists can find you and request the days you open.";

  return (
    <div className="mx-auto max-w-[88rem] space-y-6">
      <header className="grid min-w-0 overflow-hidden rounded-[2rem] border border-line bg-white shadow-soft lg:grid-cols-[1.25fr_1fr]">
        <div className="flex min-w-0 gap-4 p-5 sm:p-7">
          <Avatar aria-hidden className="size-16 shrink-0 rounded-3xl"><AvatarFallback className="rounded-3xl bg-primary-soft text-2xl font-extrabold text-primary">{d.name.trim()[0]}</AvatarFallback></Avatar>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{d.name}</h1>
            <p className="mt-1 text-sm font-semibold text-primary">{d.specialties.join(" / ") || "Local guide"}</p>
            {d.certificate && <p className="mt-2 text-xs text-muted">LGU certificate {d.certificate.number} · expires {dayText(d.certificate.expiresOn, true)}</p>}
            {d.bio && <p className="mt-3 text-sm leading-relaxed text-muted">{d.bio}</p>}
            <a href="#profile" className={`${button.outline} mt-4`}>Edit profile</a>
          </div>
        </div>
        <div className="bg-ink p-5 text-white sm:p-7">
          <p className="text-sm font-semibold text-white/75">Monthly earnings · cash</p>
          <p className="mt-2 text-4xl font-extrabold tabular-nums">{pesoExact(d.monthEarnings)}</p>
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-white/20 pt-4">
            <div><p className="text-xs text-white/75">Tours served</p><p className="text-xl font-bold">{d.toursServed}</p></div>
            <div><p className="text-xs text-white/75">Average rating</p><p className="text-xl font-bold">{d.ratingCount ? d.rating.toFixed(1) : "?"}</p></div>
          </div>
        </div>
      </header>

      <VerificationChecklist links={{ certificate: "#profile", rates: "#profile" }} />
      <div className="grid gap-5 lg:grid-cols-2"><TrustPapersCard /><PartnerTrafficCard /></div>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className={`${card} space-y-2`}>
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span><span className="block text-xs font-semibold text-muted">Current visibility</span><span className="font-bold text-ink">{d.listed ? "Publicly online" : "Hidden from tourists"}</span></span>
            <Switch aria-label="Show me to tourists" checked={d.visible} disabled={d.status !== "approved"}
              onCheckedChange={(checked) => {
                setError(null);
                void setVisible({ visible: checked === true }).catch((err: unknown) => setError(errorText(err)));
              }} />
          </label>
        </section>
        <a href="#cert" className={`${card} flex items-center gap-3 hover:border-primary`}>
          <BadgeCheck className="text-primary" size={22} aria-hidden />
          <span><span className="block text-xs font-semibold text-muted">LGU status</span><span className="font-bold text-ink">{!d.certificate ? "No certificate (optional)" : !d.certificateValid ? "Certificate expired" : d.status === "approved" && !d.certificateUnchecked ? "Certificate checked" : "Waiting for the admin"}</span></span>
        </a>
      </div>
      <p className={`rounded-2xl px-4 py-3 text-sm ${d.listed ? "bg-success-soft text-success" : "bg-warning-soft text-ink"}`}>{statusNote}</p>
      {error ? <ErrorNote>{error}</ErrorNote> : null}

      <DashboardColumns>
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Calendar calendar={d.calendar} />
          <Requests requests={d.requests} />
          <Upcoming upcoming={d.upcoming} today={today} />
        </div>
        <div className="min-w-0 space-y-6">
          <section className={card} aria-labelledby="service-rates">
            <h2 id="service-rates" className="text-lg font-bold text-ink">Service rates</h2>
            <dl className="mt-3 divide-y divide-line text-sm">
              {([["Basic guiding / hour", d.rates.hourly], ["Photography add-on", d.rates.photoAddOn], ["Full-day package", d.rates.fullDayPackage]] as const).map(([label, rate]) => (
                <div className="flex items-center justify-between gap-2 py-2" key={label}><dt className="text-muted">{label}</dt><dd className="font-bold text-ink">{rate === null ? "Not offered" : pesoExact(rate)}</dd></div>
              ))}
            </dl>
            <a className={`${button.outline} mt-3 w-full`} href="#profile">Manage rates</a>
          </section>
          <ShareListingCard path={`/guides/${d.guideId}`} name={d.name} listed={d.listed} />
          <Reviews reviews={d.reviews} />
          <Certificate certificate={d.certificate} valid={d.certificateValid} checked={d.status === "approved" && !d.certificateUnchecked} />
          <ProfileEditor key={`${d.bio}|${d.specialties.join()}|${JSON.stringify(d.rates)}`} bio={d.bio} specialties={d.specialties} rates={d.rates} />
        </div>
      </DashboardColumns>
    </div>
  );
}

function Requests({ requests }: { requests: Booking[] }) {
  return (
    <section className={card} aria-labelledby="requests">
      <h2 id="requests" className="mb-4 flex items-center gap-2 text-lg font-bold text-ink">
        Booking requests {requests.length > 0 ? <span className="rounded-full bg-primary px-2 text-xs text-white">{requests.length} new</span> : null}
      </h2>
      {requests.length === 0 ? (
        <p className="text-sm text-muted">New requests from tourists appear here.</p>
      ) : (
        <ul className="space-y-4">
          {requests.map((r) => (
            <RequestRow key={r._id} r={r} />
          ))}
        </ul>
      )}
    </section>
  );
}

function RequestRow({ r }: { r: Booking }) {
  const respond = useMutation(api.guides.respond);
  const [itinerary, setItinerary] = useState("");
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setBusy(accept ? "yes" : "no");
    setError(null);
    respond({ guideBookingId: r._id as Id<"guideBookings">, accept, itinerary })
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setBusy(null));
  };
  return (
    <li className="rounded-2xl bg-cream p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-ink">
          {r.touristFirstName} · <Users size={14} className="inline" aria-hidden /> {r.groupSize} pax
        </p>
        <p className="text-sm font-semibold text-ink">
          {dayLabel(r.date)} · {r.startTime}
        </p>
      </div>
      <p className="mt-1 text-sm text-muted">
        {requestLabel(r)} · <b className="text-ink">{pesoExact(r.quote.total)}</b> cash
      </p>
      {r.answerBy ? <p className="mt-1 text-xs font-semibold text-warning">Answer by {manilaDateTime(r.answerBy)}, or the request closes.</p> : null}
      {r.note ? <p className="mt-2 rounded-xl bg-white p-2 text-sm text-ink">&ldquo;{r.note}&rdquo;</p> : null}
      <label className="mt-3 block">
        <span className="sr-only">Plan for the day (optional, sent when you accept)</span>
        <Textarea value={itinerary} maxLength={500} onChange={(e) => setItinerary(e.target.value)} placeholder="Plan for the day (optional, sent when you accept)" className={`min-h-11 rounded-2xl px-4 min-h-16 py-2`} />
      </label>
      {error ? <div className="mt-2"><ErrorNote>{error}</ErrorNote></div> : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button type="button" disabled={busy !== null} onClick={() => answer(false)} variant="outline" size="lg">
          {busy === "no" ? "…" : "Decline"}
        </Button>
        <Button type="button" disabled={busy !== null} onClick={() => answer(true)} size="lg">
          {busy === "yes" ? "…" : "Accept"}
        </Button>
      </div>
    </li>
  );
}

function Upcoming({ upcoming, today }: { upcoming: Booking[]; today: string }) {
  const complete = useMutation(api.guides.complete);
  const cancel = useMutation(api.guides.cancelByGuide);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className={card} aria-labelledby="upcoming">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="upcoming" className="text-lg font-bold text-ink">Your tours</h2>
        {upcoming.some((b) => b.date === today) ? <CheckInScanButton label="Scan to start a tour" /> : null}
      </div>
      {upcoming.some((b) => b.date === today) ? <p className="mb-3 text-sm text-muted">Scan your guests&apos; check-in QR when you meet them to start the tour, and again at the end to complete it. The scans are the proof the tour happened.</p> : null}
      {error ? <div className="mb-3"><ErrorNote>{error}</ErrorNote></div> : null}
      {upcoming.length === 0 ? (
        <p className="text-sm text-muted">Accepted tours appear here.</p>
      ) : (
        <ul className="divide-y divide-line">
          {upcoming.map((b) => (
            <li key={b._id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                <span className="block font-semibold text-ink">
                  {dayLabel(b.date)} · {b.startTime} · {b.touristFirstName} ({b.groupSize} pax)
                </span>
                <span className="block text-xs text-muted">
                  {requestLabel(b)} · {pesoExact(b.quote.total)} cash{b.itinerary ? ` · ${b.itinerary}` : ""}
                </span>
                {b.feeWaiting ? <span className="block text-xs font-semibold text-warning">Waiting for the tourist to pay Kadao&apos;s fee. If they do not, the tour is cancelled and your day freed.</span> : null}
              </span>
              {needsCheckInScan(b.date) && !(b.checkedInAt !== null && b.date < today) ? (
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${b.checkedInAt !== null ? "bg-success-soft text-success" : "bg-primary-soft text-primary"}`}>
                  {b.checkedInAt !== null ? (b.request.kind === "fullDay" ? "Started · mark it done tomorrow" : "Started · scan again at the end") : b.date < today ? "Never scanned in · Kadao will ask you" : b.date === today ? "Scan the QR to start" : "Upcoming"}
                </span>
              ) : b.date <= today ? (
                <Button type="button"
                  onClick={() => {
                    setError(null);
                    complete({ guideBookingId: b._id as Id<"guideBookings"> }).catch((e: unknown) => setError(errorText(e)));
                  }}
                  size="lg"
 >
                  Mark done · cash received
                </Button>
              ) : (
                <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">Upcoming</span>
              )}
              {b.canCancel ? (
                <CancelWithReason label="Cancel tour" confirmLabel="Cancel this tour" note="The tourist is told at once and the day closes in your calendar." onCancel={(reason) => cancel({ guideBookingId: b._id as Id<"guideBookings">, reason })} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Calendar({ calendar }: { calendar: Dashboard["calendar"] }) {
  const setDay = useMutation(api.guides.setDay);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  // Align the grid to weekdays: blank cells before the first day.
  const lead = new Date(`${calendar[0]!.date}T00:00:00Z`).getUTCDay();
  return (
    <section className={card} aria-labelledby="calendar">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="calendar" className="flex items-center gap-2 text-lg font-bold text-ink">
          <CalendarDays size={18} className="text-primary" aria-hidden /> Availability
        </h2>
        <p className="flex flex-wrap gap-3 text-xs text-muted">
          <span className="flex items-center gap-1"><span className="size-3 rounded bg-success-soft ring-1 ring-success/40" /> Open</span>
          <span className="flex items-center gap-1"><span className="size-3 rounded bg-primary" /> Booked</span>
          <span className="flex items-center gap-1"><span className="size-3 rounded bg-cream ring-1 ring-line" /> Off</span>
        </p>
      </div>
      <p className="mb-3 text-sm text-muted">Tap a day to open or close it. Tourists can only request open days.</p>
      {error ? <div className="mb-3"><ErrorNote>{error}</ErrorNote></div> : null}
      <div className="grid grid-cols-7 gap-1.5 text-center text-xs" role="group" aria-label="Next five weeks">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
          <div key={w} className="font-bold uppercase text-muted">{w}</div>
        ))}
        {Array.from({ length: lead }, (_, i) => <div key={`lead-${i}`} />)}
        {calendar.map((c) => (
          <button
            key={c.date}
            type="button"
            disabled={c.state === "booked" || pending !== null}
            aria-label={`${dayLabel(c.date)}: ${c.state === "booked" ? "booked" : c.state === "available" ? "open, tap to close" : "off, tap to open"}`}
            onClick={() => {
              setPending(c.date);
              setError(null);
              setDay({ date: c.date, available: c.state !== "available" })
                .catch((e: unknown) => setError(errorText(e)))
                .finally(() => setPending(null));
            }}
            className={`flex h-11 flex-col items-center justify-center rounded-xl font-bold sm:h-12 ${
              c.state === "booked" ? "bg-primary text-white" : c.state === "available" ? "bg-success-soft text-success ring-1 ring-success/40 hover:bg-success/20" : "bg-cream text-muted hover:ring-1 hover:ring-primary/30"
            } ${pending === c.date ? "opacity-50" : ""}`}
 >
            {Number(c.date.slice(8))}
          </button>
        ))}
      </div>
    </section>
  );
}

function Reviews({ reviews }: { reviews: Dashboard["reviews"] }) {
  return (
    <section className={card} aria-labelledby="reviews">
      <h2 id="reviews" className="mb-4 text-lg font-bold text-ink">Recent reviews</h2>
      {reviews.length === 0 ? (
        <p className="text-sm text-muted">Ratings from completed tours appear here.</p>
      ) : (
        <ul className="space-y-4">
          {reviews.map((r) => (
            <ReviewRow key={r._id} r={r} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ReviewRow({ r }: { r: Dashboard["reviews"][number] }) {
  const reply = useMutation(api.guides.replyReview);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="rounded-2xl bg-cream p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-ink">
        <Star size={14} className="fill-star text-star" aria-hidden /> {r.rating} · {r.touristFirstName} · <span className="font-normal text-muted">{manilaDateTime(r.at)}</span>
      </p>
      {r.comment ? <p className="mt-2 text-sm text-ink">&ldquo;{r.comment}&rdquo;</p> : null}
      {r.reply ? (
        <p className="mt-3 rounded-xl bg-white p-3 text-sm text-ink">
          <span className="block text-xs font-bold uppercase tracking-widest text-muted">Your reply</span>
          {r.reply}
        </p>
      ) : open ? (
        <div className="mt-3 space-y-2">
          <Textarea value={text} maxLength={500} onChange={(e) => setText(e.target.value)} className={`min-h-11 rounded-2xl px-4 min-h-16 py-2`} aria-label="Your reply" />
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <Button type="button"
            disabled={!text.trim()}
            onClick={() => {
              setError(null);
              reply({ reviewId: r._id as Id<"guideReviews">, reply: text }).catch((e: unknown) => setError(errorText(e)));
            }}
            size="lg"
 >
            Send reply
          </Button>
        </div>
      ) : (
        <Button type="button" onClick={() => setOpen(true)} variant="link" className="mt-2 min-h-11 gap-1 px-0">
          <MessageSquareReply size={14} aria-hidden /> Reply to review
        </Button>
      )}
    </li>
  );
}

function Certificate({ certificate, valid, checked }: { certificate: Dashboard["certificate"]; valid: boolean; checked: boolean }) {
  const submit = useMutation(api.guides.submitCertificate);
  const [number, setNumber] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className={card} aria-labelledby="cert">
      <h2 id="cert" className="flex items-center gap-2 text-lg font-bold text-ink">
        <BadgeCheck size={18} className="text-primary" aria-hidden /> LGU certificate
      </h2>
      {certificate ? (
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-widest text-muted">Number</dt>
            <dd className="font-semibold text-ink">{certificate.number}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-widest text-muted">Expires</dt>
            <dd className={`font-semibold ${valid ? "text-ink" : "text-danger"}`}>{dayText(certificate.expiresOn, true)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-[10px] font-bold uppercase tracking-widest text-muted">Status</dt>
            <dd className="font-semibold text-ink">{!valid ? "Expired" : checked ? "Verified by the admin" : "Waiting for the admin"}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted">No certificate yet. It is optional, and it counts toward the Kadao Trusted badge.</p>
      )}
      <form
        className="mt-4 space-y-2 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          setPending(true);
          setError(null);
          submit({ number, expiresOn })
            .then(() => {
              setNumber("");
              setExpiresOn("");
            })
            .catch((err: unknown) => setError(errorText(err)))
            .finally(() => setPending(false));
        }}
 >
        <p className="text-xs font-bold uppercase tracking-widest text-muted">{certificate ? "Renewed certificate" : "Add your certificate"}</p>
        <Input className="min-h-11 rounded-2xl px-4" placeholder="Certificate number" value={number} maxLength={40} onChange={(e) => setNumber(e.target.value)} aria-label="Certificate number" />
        <DatePicker className="min-h-11 rounded-2xl px-4" value={expiresOn} min={manilaToday()} onChange={(day) => setExpiresOn(day)} aria-label="Expiry date" />
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <Button type="submit" disabled={pending || number.trim().length < 3 || !expiresOn} variant="outline" size="lg" className="w-full">
          {pending ? "Sending…" : "Send to the admin"}
        </Button>
        <p className="text-xs text-muted">The admin checks it with the LGU tourism office.</p>
      </form>
    </section>
  );
}

function ProfileEditor({ bio, specialties, rates }: Pick<Dashboard, "bio" | "specialties" | "rates">) {
  const update = useMutation(api.guides.updateProfile);
  const [form, setForm] = useState({ bio, specialties: specialties.join(", "), hourly: toPesos(rates.hourly), photoAddOn: toPesos(rates.photoAddOn), fullDayPackage: toPesos(rates.fullDayPackage) });
  const [state, setState] = useState<{ pending: boolean; error: string | null; saved: boolean }>({ pending: false, error: null, saved: false });
  const set = (patch: Partial<typeof form>) => {
    setForm({ ...form, ...patch });
    setState({ ...state, saved: false });
  };
  return (
    <section className={card} aria-labelledby="profile">
      <h2 id="profile" className="scroll-mt-24 text-lg font-bold text-ink">Profile and rates</h2>
      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (state.pending) return;
          const hourly = parsePesos(form.hourly);
          if (hourly === null) return setState({ pending: false, error: "Enter your hourly rate, for example 350 or 350.50.", saved: false });
          const photoAddOn = parseOptionalPesos(form.photoAddOn);
          const fullDayPackage = parseOptionalPesos(form.fullDayPackage);
          if (photoAddOn === undefined || fullDayPackage === undefined) {
            return setState({ pending: false, error: "Enter prices as numbers, for example 350 or 350.50, or leave them blank.", saved: false });
          }
          setState({ pending: true, error: null, saved: false });
          update({
            bio: form.bio,
            specialties: form.specialties.split(",").map((s) => s.trim()).filter(Boolean),
            rates: { hourly, photoAddOn, fullDayPackage },
          })
            .then(() => setState({ pending: false, error: null, saved: true }))
            .catch((err: unknown) => setState({ pending: false, error: errorText(err), saved: false }));
        }}
 >
        <label className="block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">About you</span>
          <Textarea className={`min-h-11 rounded-2xl px-4 min-h-24 py-2`} maxLength={500} value={form.bio} onChange={(e) => set({ bio: e.target.value })} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">Specialties (comma-separated, up to 5)</span>
          <Input className="min-h-11 rounded-2xl px-4" value={form.specialties} onChange={(e) => set({ specialties: e.target.value })} />
        </label>
        <div className="grid gap-3">
          <RateField label="Guiding per hour (₱)" value={form.hourly} onChange={(hourly) => set({ hourly })} required />
          <RateField label="Photographer add-on per tour (₱, optional)" value={form.photoAddOn} onChange={(photoAddOn) => set({ photoAddOn })} />
          <RateField label="Full-day package, photos included (₱, optional)" value={form.fullDayPackage} onChange={(fullDayPackage) => set({ fullDayPackage })} />
        </div>
        <p className="flex items-center gap-2 text-xs text-muted">
          <Clock3 size={12} aria-hidden /> Tourists pay you in cash at the tour. Leave an option empty if you don&apos;t offer it.
        </p>
        {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
        {state.saved ? <p className="text-sm font-semibold text-success">Saved.</p> : null}
        <Button type="submit" disabled={state.pending} size="lg" className="w-full">
          {state.pending ? "Saving…" : "Save profile"}
        </Button>
      </form>
    </section>
  );
}

function RateField({ label, value, onChange, required }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      <Input className="min-h-11 rounded-2xl px-4" type="number" min="1" step="1" inputMode="numeric" required={required} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
