"use client";

import { api } from "@kadao/backend/api";
import { addDays, dayText, type ExtraPaper } from "@kadao/core";
import { useAction as useConvexAction, useMutation, useQuery } from "convex/react";
import { Award, FileUp } from "lucide-react";
import { useRef, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert, Pill } from "@/components/ui/console-ui";
import { dashboardCard } from "@/components/ui/dashboard";
import { useAction } from "@/features/admin/use-action";
import { UserFacingError } from "@/lib/errors";
import { manilaToday } from "@/lib/format";

const MAX_BYTES = 10 * 1024 * 1024;
const STATUS = { submitted: { tone: "warning", label: "Waiting for the admin" }, approved: { tone: "success", label: "Accepted" }, rejected: { tone: "danger", label: "Not accepted" } } as const;

/**
 * G-08 Kadao Trusted: send extra papers (2 accepted and current make you Trusted: gold badge, first in lists and
 * "Recommended by Kadao"). Only once Verified; drivers show theirs to an admin instead.
 */
export function TrustPapersCard() {
  const data = useQuery(api.trust.mine, {});
  const uploadMedia = useConvexAction(api.media.upload);
  const submit = useMutation(api.trust.submit);
  const remove = useMutation(api.trust.remove);
  const confirm = useConfirm();
  const { error, pending, run } = useAction();
  const [paper, setPaper] = useState<ExtraPaper | "">("");
  const [expiresOn, setExpiresOn] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  if (!data || !data.verified) return null;
  const today = manilaToday();
  const accepted = data.rows.filter((r) => r.status === "approved" && r.expiresOn >= today).length;

  async function send() {
    if (!file || !paper) return;
    if (!(file.type.startsWith("image/") || file.type === "application/pdf") || file.size > MAX_BYTES) throw new UserFacingError("Choose a photo or PDF of the paper under 10 MB.");
    const fileId = await uploadMedia({ purpose: "trust_paper", bytes: await file.arrayBuffer(), mime: file.type });
    await submit({ paper, fileId, expiresOn });
    setFile(null);
    setPaper("");
    setExpiresOn("");
  }

  return (
    <section aria-labelledby="trusted-title" className={`${dashboardCard} space-y-3 p-5 sm:p-6`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="trusted-title" className="flex items-center gap-2 text-lg font-bold text-ink"><Award size={20} className="text-primary" aria-hidden />Kadao Trusted</h2>
        {data.trusted ? <Pill tone="success">Trusted until {dayText(data.trustedUntil ?? "", true)}</Pill> : <span className="text-sm font-semibold text-primary">{Math.min(accepted, 2)} of 2</span>}
      </div>
      <p className="text-sm text-muted">
        {data.trusted
          ? "Guests see the gold badge, you come first in lists and Kadao recommends you. Keep at least 2 papers current."
          : "Send 2 of these papers to get the gold badge, come first in lists and be recommended by Kadao:"}
      </p>
      {!data.trusted ? <p className="text-sm text-ink">{data.papers.map((p) => p.label).join(" · ")}</p> : null}
      {data.rows.length ? (
        <ul className="divide-y divide-line text-sm">
          {data.rows.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1"><b>{r.label}</b><span className="block text-xs text-muted">{r.expiresOn < today ? `Expired on ${dayText(r.expiresOn, true)}` : `Valid until ${dayText(r.expiresOn, true)}`}{r.recorded ? " · seen by Kadao" : ""}</span>{r.note ? <span className="block text-xs text-danger">Admin: {r.note}</span> : null}</span>
              <Pill tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Pill>
              {r.fileUrl ? <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-primary underline">View</a> : null}
              <Button type="button" variant="link" size="sm" className="min-h-0 px-0 text-xs text-muted underline" disabled={pending} onClick={() => void (async () => {
                if (await confirm({ title: `Remove ${r.label}?`, body: r.status === "approved" ? "It stops counting toward Kadao Trusted." : undefined, confirmLabel: "Remove", danger: true })) await run(() => remove({ paperId: r._id }));
              })()}>Remove</Button>
            </li>
          ))}
        </ul>
      ) : null}
      {data.canUpload ? (
        <>
          {error ? <Alert>{error}</Alert> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Select value={paper} onValueChange={(v) => setPaper(v as ExtraPaper | "")}><SelectTrigger aria-label="Paper"><SelectValue placeholder="Choose a paper" /></SelectTrigger><SelectContent>
              {data.papers.map((p) => <SelectItem key={p.paper} value={p.paper}>{p.label}</SelectItem>)}
            </SelectContent></Select>
            <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <Button type="button" variant="outline" className="inline-flex items-center gap-2" onClick={() => input.current?.click()}><FileUp size={16} aria-hidden />{file ? file.name.slice(0, 24) : "Choose file"}</Button>
            <DatePicker aria-label="Expires on" min={today} max={addDays(today, 5 * 365)} value={expiresOn} onChange={(day) => setExpiresOn(day)} wrapperClassName="w-auto" />
            <Button type="button" disabled={pending || !file || !paper || !expiresOn} onClick={() => void run(send)}>{pending ? "Sending…" : "Send"}</Button>
          </div>
        </>
      ) : <p className="text-sm text-muted">Show these papers to the Kadao admin; they record them for you.</p>}
    </section>
  );
}
