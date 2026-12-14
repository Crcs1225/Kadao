"use client";

import { api } from "@kadao/backend/api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TrustedBadge } from "@/components/ui/trusted-badge";
import type { Id } from "@kadao/backend/dataModel";
import { quoteGuide, type GuideRequest } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, BadgeCheck, Star } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { button, card, ErrorNote } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaDateTime, manilaToday, pesoExact } from "@/lib/format";
import { PageLoading } from "@/components/ui/loading";
import { PublicCatalogGate } from "./public-catalog-gate";
import { ShareButton } from "./share-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Public profile of a verified guide, with the request form for signed-in tourists (P2-02). */
export function GuideProfilePage() {
  return <PublicCatalogGate service="guides" needsSettings><GuideProfileContent /></PublicCatalogGate>;
}

function GuideProfileContent() {
  const { guideId } = useParams<{ guideId: Id<"guides"> }>();
  const g = useQuery(api.guides.get, { guideId, onDate: manilaToday() });
  const profile = useQuery(api.me.profile, {});

  if (g === undefined) return <PageLoading />;
  if (g === null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-extrabold text-ink">This guide is not available</h1>
        <p className="mt-2 text-muted">They may be paused or their certificate is being renewed.</p>
        <Link href="/guides#local-guides" className={`${button.primary} mt-6`}>
          See other guides
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/guides#local-guides" className="mb-6 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-primary">
        <ArrowLeft size={18} aria-hidden /> All guides
      </Link>
      <div className="grid gap-8 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className={card}>
            <div className="flex items-center gap-4">
              <span className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-accent text-2xl font-extrabold text-white">{g.name.slice(0, 1)}</span>
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-ink">{g.name}{g.trusted ? <TrustedBadge className="ml-2" /> : null}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-bold text-success">
                    <BadgeCheck size={12} aria-hidden /> LGU-certified · until {g.certificate?.expiresOn}
                  </span>
                  {g.ratingCount > 0 ? (
                    <span className="inline-flex items-center gap-1">
                      <Star size={14} className="fill-star text-star" aria-hidden /> {g.rating.toFixed(1)} ({g.ratingCount})
                    </span>
                  ) : null}
                </p>
                <ShareButton kind="guide" listingId={g._id} name={g.name} className="mt-2 w-fit" />
              </div>
            </div>
            <p className="mt-5 text-ink">{g.bio}</p>
            {g.specialties.length ? (
              <ul className="mt-4 flex flex-wrap gap-2">
                {g.specialties.map((s) => (
                  <li key={s} className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{s}</li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className={card}>
            <h2 className="mb-3 text-lg font-bold text-ink">Rates · paid in cash at the tour</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Guiding, per hour</dt><dd className="font-bold text-ink">{pesoExact(g.rates.hourly)}</dd></div>
              {g.rates.photoAddOn !== null ? <div className="flex justify-between"><dt className="text-muted">Photographer add-on, per tour</dt><dd className="font-bold text-ink">{pesoExact(g.rates.photoAddOn)}</dd></div> : null}
              {g.rates.fullDayPackage !== null ? <div className="flex justify-between"><dt className="text-muted">Full day, photos included</dt><dd className="font-bold text-ink">{pesoExact(g.rates.fullDayPackage)}</dd></div> : null}
            </dl>
          </section>

          <section className={card}>
            <h2 className="mb-3 text-lg font-bold text-ink">Reviews</h2>
            {g.reviews.length === 0 ? (
              <p className="text-sm text-muted">No reviews yet.</p>
            ) : (
              <ul className="space-y-3">
                {g.reviews.map((r) => (
                  <li key={r._id} className="rounded-2xl bg-cream p-4 text-sm">
                    <p className="font-bold text-ink">{"★".repeat(r.rating)} <span className="font-normal text-muted">· {manilaDateTime(r.at)}</span></p>
                    {r.comment ? <p className="mt-1 text-ink">&ldquo;{r.comment}&rdquo;</p> : null}
                    {r.reply ? <p className="mt-2 rounded-xl bg-white p-2 text-muted"><b className="text-ink">{g.name.split(" ")[0]}:</b> {r.reply}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="lg:col-span-2">
          {profile === undefined ? (
            <p role="status" className="text-sm text-muted">Checking your account…</p>
          ) : profile === null ? (
            <section className={`${card} text-center lg:sticky lg:top-24`}>
              <h2 className="text-lg font-bold text-ink">Request {g.name.split(" ")[0]}</h2>
              <p className="mt-2 text-sm text-muted">Sign in to pick a day and send a request.</p>
              <Link href={{ pathname: "/sign-in", query: { returnTo: `/guides/${g._id}` } }} className={`${button.primary} mt-4 w-full`}>Sign in</Link>
            </section>
          ) : profile.suspended || profile.activeRole !== "tourist" ? (
            <section className={`${card} lg:sticky lg:top-24`}>
              <p className="text-sm text-muted">Only tourist accounts can request a guide.</p>
            </section>
          ) : (
            <RequestForm guideId={g._id} name={g.name} rates={g.rates} freeDates={g.freeDates} />
          )}
        </aside>
      </div>
    </div>
  );
}

function RequestForm({ guideId, name, rates, freeDates }: { guideId: Id<"guides">; name: string; rates: Parameters<typeof quoteGuide>[0]; freeDates: string[] }) {
  const router = useRouter();
  const request = useMutation(api.guides.request);
  const [date, setDate] = useState(freeDates[0] ?? "");
  const [startTime, setStartTime] = useState("08:00");
  const [kind, setKind] = useState<"hourly" | "fullDay">("hourly");
  const [hours, setHours] = useState(3);
  const [photoAddOn, setPhotoAddOn] = useState(false);
  const [groupSize, setGroupSize] = useState(2);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const req: GuideRequest = kind === "fullDay" ? { kind: "fullDay" } : { kind: "hourly", hours, photoAddOn: photoAddOn && rates.photoAddOn !== null };
  // Preview only: the server computes the price again from the guide's rates.
  const preview = (() => {
    try {
      return quoteGuide(rates, req);
    } catch {
      return null;
    }
  })();

  if (freeDates.length === 0) {
    return (
      <section className={`${card} lg:sticky lg:top-24`}>
        <h2 className="text-lg font-bold text-ink">Request {name.split(" ")[0]}</h2>
        <p className="mt-2 text-sm text-muted">No open days in the next weeks. Check back later or choose another guide.</p>
      </section>
    );
  }

  return (
    <form
      className={`${card} space-y-4 lg:sticky lg:top-24`}
      onSubmit={(e) => {
        e.preventDefault();
        if (inFlight.current) return;
        inFlight.current = true;
        setPending(true);
        setError(null);
        request({ guideId, date, startTime, groupSize, request: req, note })
          .then(() => router.push("/dashboard/guides"))
          .catch((err: unknown) => {
            setError(errorText(err));
            inFlight.current = false;
            setPending(false);
          });
      }}
 >
      <h2 className="text-lg font-bold text-ink">Request {name.split(" ")[0]}</h2>
      <label className="block">
        <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">Day (open days only)</span>
        <Select value={date} onValueChange={(v) => setDate(v)}><SelectTrigger className="min-h-11 rounded-2xl px-4"><SelectValue /></SelectTrigger><SelectContent>
          {freeDates.map((d) => (
            <SelectItem key={d} value={d}>{dayLabel(d)}</SelectItem>
          ))}
        </SelectContent></Select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">Start</span>
          <Input className="min-h-11 rounded-2xl px-4" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">Group size</span>
          <Input className="min-h-11 rounded-2xl px-4" type="number" min={1} max={20} value={groupSize} onChange={(e) => setGroupSize(Number(e.target.value))} required />
        </label>
      </div>
      <fieldset>
        <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">What you need</legend>
        <div className="flex flex-wrap gap-2">
          <label className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold ${kind === "hourly" ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
            <input type="radio" name="kind" checked={kind === "hourly"} onChange={() => setKind("hourly")} className="sr-only" /> By the hour
          </label>
          {rates.fullDayPackage !== null ? (
            <label className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold ${kind === "fullDay" ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
              <input type="radio" name="kind" checked={kind === "fullDay"} onChange={() => setKind("fullDay")} className="sr-only" /> Full-day package
            </label>
          ) : null}
        </div>
      </fieldset>
      {kind === "hourly" ? (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">Hours</span>
            <Input className="min-h-11 rounded-2xl px-4" type="number" min={1} max={10} value={hours} onChange={(e) => setHours(Number(e.target.value))} required />
          </label>
          {rates.photoAddOn !== null ? (
            <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-ink">
              <Checkbox checked={photoAddOn} onCheckedChange={(checked) => setPhotoAddOn(checked === true)} /> Add the photographer-assistant ({pesoExact(rates.photoAddOn)})
            </label>
          ) : null}
        </div>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">Note for the guide (optional)</span>
        <Textarea className={`min-h-11 rounded-2xl px-4 min-h-20 py-2`} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Places you want to see, ages of kids, pickup spot…" />
      </label>
      {preview ? (
        <div className="rounded-2xl bg-cream p-4 text-sm">
          {preview.lines.map((l) => (
            <p key={l.label} className="flex justify-between"><span className="text-muted">{l.label}</span><span className="font-semibold text-ink">{pesoExact(l.amount)}</span></p>
          ))}
          <p className="mt-2 flex justify-between border-t border-line pt-2 font-bold text-ink"><span>Total · cash to the guide</span><span className="text-primary">{pesoExact(preview.total)}</span></p>
        </div>
      ) : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="submit" disabled={pending || !date || !preview} size="lg" className="w-full">
        {pending ? "Sending…" : "Send request"}
      </Button>
      <p className="text-xs text-muted">Nothing is paid now. The guide accepts or declines; you pay them in cash on the day.</p>
    </form>
  );
}
