"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { BUG_SEVERITY_LABEL, BUG_STATUS_LABEL, BUG_STATUSES, MAX_BUG_REPLY, type BugStatus } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Choice, Choices } from "@/components/ui/choices";
import { Alert, Pill } from "@/components/ui/console-ui";
import { Modal, type ModalHandle } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { BUG_SEVERITY_TONE } from "@/features/bug-reports/bug-labels";
import { PhotoStrip } from "@/features/restaurants/claim-parts";
import { manilaDateTime } from "@/lib/format";

import { useAction } from "./use-action";

type Detail = NonNullable<FunctionReturnType<typeof api.bugReports.detail>>;

export function BugReportDialog({ reportId, onClose }: { reportId: Id<"bugReports">; onClose: () => void }) {
  const dialog = useRef<ModalHandle>(null);
  const report = useQuery(api.bugReports.detail, { reportId });
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <Modal title="Bug report" ref={dialog} onClose={onClose} className="max-w-2xl">
      {report ? <BugReportContent report={report} close={() => dialog.current?.close()} /> : (
        <p role="status" className="text-sm text-muted">{report === undefined ? "Loading report…" : "This report is no longer available."}</p>
      )}
    </Modal>
  );
}

function BugReportContent({ report: r, close }: { report: Detail; close: () => void }) {
  const update = useMutation(api.bugReports.update);
  const { error, pending, run } = useAction();
  const [status, setStatus] = useState<BugStatus>(r.status);
  const [reply, setReply] = useState(r.reply ?? "");
  const changed = status !== r.status || reply.trim() !== (r.reply ?? "");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Pill tone={BUG_SEVERITY_TONE[r.severity]}>{BUG_SEVERITY_LABEL[r.severity]}</Pill>
        {r.reporterName} · {manilaDateTime(r._creationTime)} · {r.phoneModel}{r.appVersion ? ` · App ${r.appVersion}` : ""}
      </div>
      {([["What happened", r.whatHappened], ["Steps", r.steps], ["What they expected", r.expected]] as const).map(([title, body]) => (
        <section key={title}>
          <h3 className="text-sm font-bold">{title}</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{body}</p>
        </section>
      ))}
      {r.photoUrls.length ? (
        <section>
          <h3 className="mb-2 text-sm font-bold">Screenshots</h3>
          <PhotoStrip urls={r.photoUrls} label="Screenshot" />
        </section>
      ) : null}
      <section>
        <h3 className="mb-2 text-sm font-bold">Status</h3>
        <Choices value={status} aria-label="Set status">
          {BUG_STATUSES.map((s) => <Choice key={s} value={s} onClick={() => setStatus(s)}>{BUG_STATUS_LABEL[s]}</Choice>)}
        </Choices>
      </section>
      <label className="block text-sm font-bold">Reply to the tester (optional)
        <Textarea className="mt-1 min-h-24 py-2" maxLength={MAX_BUG_REPLY} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="e.g. Fixed in version 1.5.1. Please update the app and try again." />
        <span className="mt-1 block text-xs font-normal text-muted">The tester sees this on the Report a problem page and gets a notice.</span>
      </label>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={close}>Close</Button>
        <Button type="button" disabled={pending || !changed} onClick={() => void run(async () => { await update({ reportId: r._id, status, reply }); close(); })}>{pending ? "Saving…" : "Save"}</Button>
      </div>
    </div>
  );
}
