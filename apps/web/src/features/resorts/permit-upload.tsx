"use client";

import { dayText } from "@kadao/core";
import { api } from "@kadao/backend/api";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { Alert, Pill } from "@/components/ui/console-ui";
import { useAction } from "@/features/admin/use-action";
import { UserFacingError } from "@/lib/errors";
import { manilaDateTime, manilaToday } from "@/lib/format";
import { Button } from "@/components/ui/button";

const MAX_BYTES = 10 * 1024 * 1024;

/** P1-13: upload the business permit (photo or PDF) with its expiry date for the admin to check. */
export function PermitUpload() {
  const permit = useQuery(api.resortPermits.mine, {});
  const uploadMedia = useConvexAction(api.media.upload);
  const submit = useMutation(api.resortPermits.submit);
  const { error, pending, run } = useAction();
  const [expiresOn, setExpiresOn] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  if (permit === undefined) return null;
  const upload = permit.upload;

  async function send() {
    if (!file) return;
    if (!(file.type.startsWith("image/") || file.type === "application/pdf") || file.size > MAX_BYTES) throw new UserFacingError("Choose a photo or PDF of the permit under 10 MB.");
    const fileId = await uploadMedia({ purpose: "resort_permit", bytes: await file.arrayBuffer(), mime: file.type });
    await submit({ fileId, expiresOn });
    setFile(null);
    setExpiresOn("");
  }

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      <p className="font-semibold text-ink">Upload your business permit</p>
      {permit.fileUrl ? <p className="text-sm"><a href={permit.fileUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">View the permit on file</a></p> : null}
      {upload ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Pill tone={upload.status === "submitted" ? "warning" : "danger"}>{upload.status === "submitted" ? "Waiting for the admin" : "Not accepted"}</Pill>
          <span className="text-muted">Sent {manilaDateTime(upload.submittedAt)}, expires {dayText(upload.expiresOn, true)}.</span>
          {upload.note ? <span className="w-full text-ink">Admin: {upload.note}</span> : null}
        </div>
      ) : null}
      <p className="text-sm text-muted">A clear photo or PDF of the current permit, up to 10 MB. The Kadao admin checks it; once on file, guests see the Verified badge. You get reminders 30, 7 and 1 days before it expires.</p>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap items-end gap-3">
        <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        <Button type="button" variant="outline" className="inline-flex items-center gap-2" onClick={() => input.current?.click()}>
          <FileUp size={16} aria-hidden />{file ? file.name.slice(0, 30) : "Choose file"}
        </Button>
        <label className="block text-sm font-semibold text-ink">Expires on<DatePicker className="mt-1" min={manilaToday()} value={expiresOn} onChange={(day) => setExpiresOn(day)} /></label>
        <Button type="button" disabled={pending || !file || !expiresOn} onClick={() => void run(send)}>{pending ? "Sending…" : "Send to Kadao"}</Button>
      </div>
    </div>
  );
}
