"use client";

import { api } from "@kadao/backend/api";
import { addDays, dayText, RESTAURANT_PAPER_LABEL, type RestaurantPaperKind } from "@kadao/core";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Alert, Pill, Section } from "@/components/ui/console-ui";
import { Button } from "@/components/ui/button";
import { useAction } from "@/features/admin/use-action";
import { UserFacingError } from "@/lib/errors";
import { manilaDateTime, manilaToday } from "@/lib/format";

const MAX_BYTES = 10 * 1024 * 1024;
const KINDS = Object.keys(RESTAURANT_PAPER_LABEL) as RestaurantPaperKind[];

/** G-06: the restaurant's business permit or barangay business clearance, with its expiry, for the admin to check. */
export function RestaurantPermitSection() {
  const permit = useQuery(api.restaurantPermits.mine, {});
  const uploadMedia = useConvexAction(api.media.upload);
  const submit = useMutation(api.restaurantPermits.submit);
  const { error, pending, run } = useAction();
  const [kind, setKind] = useState<RestaurantPaperKind>("business_permit");
  const [expiresOn, setExpiresOn] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  if (!permit) return null;
  const today = manilaToday();
  const onFile = permit.permit;
  const valid = !!onFile && onFile.expiresOn >= today;
  const upload = permit.upload;

  async function send() {
    if (!file) return;
    if (!(file.type.startsWith("image/") || file.type === "application/pdf") || file.size > MAX_BYTES) throw new UserFacingError("Choose a photo or PDF of the paper under 10 MB.");
    const fileId = await uploadMedia({ purpose: "restaurant_permit", bytes: await file.arrayBuffer(), mime: file.type });
    await submit({ fileId, kind, expiresOn });
    setFile(null);
    setExpiresOn("");
  }

  return (
    <div id="permit" className="scroll-mt-24">
      <Section title="Business permit or barangay clearance">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Pill tone={valid ? "success" : "warning"}>{valid ? "Verified" : "Pending"}</Pill>
          <span className="text-muted">
            {onFile ? `${RESTAURANT_PAPER_LABEL[onFile.kind]} ${valid ? "on file until" : "expired on"} ${dayText(onFile.expiresOn, true)}.` : "No paper on file yet. Guests can send inquiries, but online orders start once it is on file."}
          </span>
          {permit.fileUrl ? <a href={permit.fileUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">View the paper on file</a> : null}
        </div>
        {upload ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <Pill tone={upload.status === "submitted" ? "warning" : "danger"}>{upload.status === "submitted" ? "Waiting for the admin" : "Not accepted"}</Pill>
            <span className="text-muted">{RESTAURANT_PAPER_LABEL[upload.kind]} sent {manilaDateTime(upload.submittedAt)}, expires {dayText(upload.expiresOn, true)}.</span>
            {upload.note ? <span className="w-full text-ink">Admin: {upload.note}</span> : null}
          </div>
        ) : null}
        <p className="mt-3 text-sm text-muted">A clear photo or PDF of the current business permit or barangay business clearance, up to 10 MB. The Kadao admin checks it. You get reminders 30, 7 and 1 days before it expires.</p>
        {error ? <Alert>{error}</Alert> : null}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block text-sm font-semibold text-ink">Paper
            <Select value={kind} onValueChange={(v) => setKind(v as RestaurantPaperKind)}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>
              {KINDS.map((k) => <SelectItem key={k} value={k}>{RESTAURANT_PAPER_LABEL[k]}</SelectItem>)}
            </SelectContent></Select>
          </label>
          <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
          <Button type="button" variant="outline" className="inline-flex items-center gap-2" onClick={() => input.current?.click()}>
            <FileUp size={16} aria-hidden />{file ? file.name.slice(0, 30) : "Choose file"}
          </Button>
          <label className="block text-sm font-semibold text-ink">Expires on<DatePicker className="mt-1" min={today} max={addDays(today, 3 * 365)} value={expiresOn} onChange={(day) => setExpiresOn(day)} /></label>
          <Button type="button" disabled={pending || !file || !expiresOn} onClick={() => void run(send)}>{pending ? "Sending…" : "Send to Kadao"}</Button>
        </div>
      </Section>
    </div>
  );
}
