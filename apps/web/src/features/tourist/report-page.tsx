"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";

import { errorText } from "@/lib/errors";

import { button, card, ErrorNote, input, PageTitle } from "./tourist-ui";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** D-09: report the driver of one of your trips. A serious report pauses the driver until the admin reviews it. */
export function ReportPage() {
  const { bookingId } = useParams<{ bookingId: Id<"bookings"> }>();
  const booking = useQuery(api.bookings.get, { bookingId });
  const categories = useQuery(api.safety.reportCategories, {});
  const generateUploadUrl = useMutation(api.safety.generateUploadUrl);
  const createReport = useMutation(api.safety.createReport);
  const [category, setCategory] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ suspended: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const selected = categories?.find((c) => c.id === category);

  async function submit() {
    if (!selected || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      let photoId: Id<"_storage"> | null = null;
      if (photo) {
        const url = await generateUploadUrl({});
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": photo.type }, body: photo });
        if (!res.ok) throw new Error("The photo could not be uploaded. Try again or send without it.");
        photoId = ((await res.json()) as { storageId: Id<"_storage"> }).storageId;
      }
      setDone(await createReport({ bookingId, category: selected.id, text, photoId }));
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith("The photo") ? e.message : errorText(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div className="min-w-0">
      <Link href={`/dashboard/bookings/${bookingId}`} className="mb-6 inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-primary">
        <ArrowLeft size={18} aria-hidden /> Back to the trip
      </Link>
      <PageTitle title="Report a problem">
        {booking?.driver ? `About your trip with ${booking.driver.name.split(" ")[0]} (${booking.driver.plate}). ` : ""}The Kadao admin reviews every report.
      </PageTitle>

      {done ? (
        <section className={card}>
          <h2 className="text-lg font-bold text-ink">Thank you. Your report was sent.</h2>
          <p className="mt-2 text-muted">
            {done.suspended ? "Because this is serious, the driver is paused until the admin reviews it." : "The admin will review it. You may be contacted about it."}
          </p>
          <Link href={`/dashboard/bookings/${bookingId}`} className={`${button.primary} mt-5`}>
            Back to the trip
          </Link>
        </section>
      ) : (
        <section className={`${card} space-y-6 p-4 sm:p-6`}>
          <fieldset>
            <legend className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">What happened?</legend>
            {categories === undefined ? (
              <p className="text-sm text-muted">Loading…</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {categories.map((c) => (
                  <label key={c.id} className={`flex min-h-12 cursor-pointer items-center rounded-2xl border px-4 text-sm font-semibold ${category === c.id ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-ink"}`}>
                    <input type="radio" name="category" value={c.id} checked={category === c.id} onChange={() => setCategory(c.id)} className="sr-only" />
                    {c.label}
                  </label>
                ))}
              </div>
            )}
            {selected?.serious ? <p className="mt-3 rounded-2xl bg-warning-soft p-3 text-sm text-ink">This is a serious report: the driver is paused until the admin reviews it.</p> : null}
          </fieldset>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted">Details (optional)</span>
            <textarea value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} className={`${input} min-h-28 py-3`} placeholder="What happened, and where?" />
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted">Photo (optional)</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setError(f && f.size > MAX_PHOTO_BYTES ? "The photo is larger than 10 MB. Choose a smaller one." : null);
                setPhoto(f && f.size <= MAX_PHOTO_BYTES ? f : null);
              }}
              className="block w-full text-sm text-muted file:mr-4 file:min-h-11 file:rounded-2xl file:border-0 file:bg-primary-soft file:px-4 file:font-semibold file:text-primary"
            />
          </label>
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <button type="button" disabled={!selected || pending} onClick={() => void submit()} className={`${button.primary} w-full`}>
            {pending ? "Sending…" : "Send report"}
          </button>
        </section>
      )}
    </div>
  );
}
