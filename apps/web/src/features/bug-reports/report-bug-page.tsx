"use client";

import { api } from "@kadao/backend/api";
import {
  BUG_SEVERITIES, BUG_SEVERITY_LABEL, BUG_STATUS_LABEL, BUG_TEXT_LIMITS, bugReportProblems, describeError, MAX_BUG_REPORTS_PER_DAY, MAX_BUG_SCREENSHOTS,
  type BugSeverity, type BugText, type BugTextField,
} from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/console-ui";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Textarea } from "@/components/ui/textarea";
import { PhotoPicker, usePhotoUpload } from "@/features/restaurants/claim-parts";
import { button, card, ErrorNote, PageTitle } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaDateTime } from "@/lib/format";

import { BUG_STATUS_TONE } from "./bug-labels";

type MyReport = NonNullable<FunctionReturnType<typeof api.bugReports.mine>>["reports"][number];

const EMPTY: BugText = { whatHappened: "", steps: "", expected: "", phoneModel: "", appVersion: "" };
const label = "grid gap-2 text-sm font-semibold text-ink";
const hint = "text-xs font-normal text-muted";
const area = "min-h-28 rounded-2xl px-4 py-3";

/** For testers: a problem in the app or website itself, with Kadao's answers to earlier reports below the form. */
export function ReportBugPage() {
  const data = useQuery(api.bugReports.mine, {});
  const [sent, setSent] = useState(false);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pt-28 pb-16 sm:px-6">
      <PageTitle title="Report a problem">
        Something in the Kadao app or website does not work? Tell us here. For a problem with a driver or a booking, open that booking and report it there.
      </PageTitle>
      {data === undefined ? <Loading /> : data === null ? (
        <section className={card}>
          <h2 className="text-lg font-bold text-ink">Finish setting up your account first</h2>
          <p className="mt-2 text-muted">Then come back to this page to send your report.</p>
          <Link href="/console" className={`${button.primary} mt-5`}>Open my account</Link>
        </section>
      ) : (
        <>
          {sent ? (
            <section className={card} role="status">
              <h2 className="text-lg font-bold text-ink">Thank you. Your report was sent.</h2>
              <p className="mt-2 text-muted">You get a notice when Kadao answers. The answer is also shown below.</p>
              {data.left > 0 ? <Button type="button" variant="outline" size="lg" className="mt-5" onClick={() => setSent(false)}>Report another problem</Button> : null}
            </section>
          ) : data.left > 0 ? <BugForm left={data.left} onSent={() => setSent(true)} /> : (
            <section className={card}>
              <h2 className="text-lg font-bold text-ink">That is all for today</h2>
              <p className="mt-2 text-muted">You sent {MAX_BUG_REPORTS_PER_DAY} reports today, the most for one day. Thank you! Please send the next one tomorrow.</p>
            </section>
          )}
          <MyReports reports={data.reports} />
        </>
      )}
    </div>
  );
}

function BugForm({ left, onSent }: { left: number; onSent: () => void }) {
  const submit = useMutation(api.bugReports.submit);
  const upload = usePhotoUpload("bug_report");
  const [text, setText] = useState(EMPTY);
  const [severity, setSeverity] = useState<BugSeverity | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const field = (name: BugTextField) => ({
    value: text[name], maxLength: BUG_TEXT_LIMITS[name].max, required: BUG_TEXT_LIMITS[name].min > 0,
    onChange: (e: { target: { value: string } }) => setText((now) => ({ ...now, [name]: e.target.value })),
  });

  async function send() {
    if (inFlight.current) return;
    const fields = bugReportProblems({ ...text, screenshots: photos.length });
    if (fields.length || !severity) {
      setError([fields.length ? describeError({ code: "invalid_details", fields }) : "", severity ? "" : "Choose how bad it is."].filter(Boolean).join(" "));
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const photoIds = [];
      for (const photo of photos) photoIds.push(await upload(photo));
      await submit({ ...text, severity, photoIds });
      onSent();
    } catch (e) {
      setError(errorText(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <form noValidate className={`${card} space-y-6 p-4 sm:p-6`} onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label className={label}>What happened?
        <Textarea {...field("whatHappened")} className={area} placeholder="e.g. The map stays white when I choose a pickup place." />
      </label>
      <label className={label}>Steps to make it happen again
        <Textarea {...field("steps")} className={area} placeholder={"1. Open Book a ride\n2. Tap the pickup place\n3. The map stays white"} />
      </label>
      <label className={label}>What did you expect?
        <Textarea {...field("expected")} className="min-h-20 rounded-2xl px-4 py-3" placeholder="e.g. To see the map and choose a place." />
      </label>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink">How bad is it?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {BUG_SEVERITIES.map((s) => (
            <label key={s} className={`flex min-h-12 cursor-pointer items-center rounded-2xl border px-4 text-sm font-semibold focus-within:ring-[3px] focus-within:ring-primary/20 ${severity === s ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
              <input type="radio" name="severity" value={s} checked={severity === s} onChange={() => setSeverity(s)} className="sr-only" />
              {BUG_SEVERITY_LABEL[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-6 sm:grid-cols-2">
        <label className={label}>Phone model
          <Input {...field("phoneModel")} className="min-h-11 rounded-2xl px-4" placeholder="e.g. Samsung Galaxy A15" />
          <span className={hint}>On a computer? Write that, with the browser.</span>
        </label>
        <label className={label}>App version
          <Input {...field("appVersion")} className="min-h-11 rounded-2xl px-4" placeholder="e.g. 1.5.0" />
          <span className={hint}>At the bottom of Account in the app. Leave it empty for the website.</span>
        </label>
      </div>
      <div className={label}>
        Screenshots (optional, up to {MAX_BUG_SCREENSHOTS})
        <PhotoPicker id="bug-screenshots" files={photos} onChange={setPhotos} max={MAX_BUG_SCREENSHOTS} />
        <span className={hint}>Only Kadao&apos;s admins see your report. Hide passwords and other people&apos;s details first. See the <Link href="/privacy" className="font-semibold text-primary underline">privacy policy</Link>.</span>
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="submit" disabled={pending} size="lg" className="w-full">{pending ? "Sending…" : "Send report"}</Button>
      <p className="text-center text-xs text-muted">You can send {left} more today.</p>
    </form>
  );
}

function MyReports({ reports }: { reports: MyReport[] }) {
  if (reports.length === 0) return null;
  return (
    <section className={card} aria-labelledby="my-bug-reports">
      <h2 id="my-bug-reports" className="text-lg font-bold text-ink">Your reports</h2>
      <ul className="mt-3 divide-y divide-line">
        {reports.map((r) => (
          <li key={r._id} className="space-y-2 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={BUG_STATUS_TONE[r.status]}>{BUG_STATUS_LABEL[r.status]}</Pill>
              <span className="text-xs text-muted">{manilaDateTime(r._creationTime)} · {BUG_SEVERITY_LABEL[r.severity]}</span>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm text-ink">{r.whatHappened}</p>
            {r.reply ? <p className="whitespace-pre-wrap break-words rounded-2xl bg-primary-soft p-3 text-sm text-ink"><strong>Kadao:</strong> {r.reply}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
