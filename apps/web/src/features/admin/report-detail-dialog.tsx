"use client";

import { api } from "@kadao/backend/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ExternalLink, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Alert, Pill } from "@/components/ui/console-ui";
import { manilaDateTime } from "@/lib/format";

import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DialogClose } from "@/components/ui/dialog";
import { Modal, type ModalHandle } from "@/components/ui/modal";
import { Checkbox } from "@/components/ui/checkbox";

export type AdminReport = NonNullable<FunctionReturnType<typeof api.adminReports.reportDetail>>;

export function ReportDetailDialog({ reportId, onClose }: { reportId: AdminReport["_id"]; onClose: () => void }) {
  const dialog = useRef<ModalHandle>(null);
  const titleId = useId();
  const report = useQuery(api.adminReports.reportDetail, { reportId });

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <Modal title="" ref={dialog} onClose={onClose} labelledBy={titleId} className="max-w-3xl p-0 sm:p-0">
      {report ? <ReportContent report={report} titleId={titleId} /> : (
        <div className="space-y-4 p-4 sm:p-6">
          <h2 id={titleId} className="text-xl font-bold">Report details</h2>
          <p role="status" className="text-sm text-muted">{report === undefined ? "Loading report…" : "This report is no longer available."}</p>
          <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Close</Button>
        </div>
      )}
    </Modal>
  );
}

function ReportContent({ report, titleId }: { report: AdminReport; titleId: string }) {
  const resolve = useMutation(api.adminReports.resolveReport);
  const setStatus = useMutation(api.adminDrivers.setDriverStatus);
  const { error, pending, run } = useAction();
  const canSuspend = report.driverStatus === "approved";
  const canReinstate = report.driverStatus === "suspended";
  const [reply, setReply] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  return (
      <div className="grid sm:max-h-[calc(100dvh-2rem-2px)] sm:grid-rows-[auto_minmax(0,1fr)_auto]">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 id={titleId} className="text-xl font-bold">{report.categoryLabel}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {report.serious ? <Pill tone="danger">Urgent</Pill> : null}
              <Pill tone={report.status === "open" ? "primary" : "neutral"}>{report.status === "open" ? "Open" : "Resolved"}</Pill>
              <time className="text-xs text-muted" dateTime={new Date(report._creationTime).toISOString()}>{manilaDateTime(report._creationTime)}</time>
            </div>
          </div>
          <DialogClose asChild>
            <button type="button" aria-label="Close report" className="grid size-10 place-items-center rounded-full text-muted hover:bg-primary-soft"><X size={19} aria-hidden="true" /></button>
            </DialogClose>
        </header>

        <div className="min-w-0 space-y-5 px-4 py-4 sm:overflow-y-auto sm:px-6 sm:py-5">
          <dl className="grid gap-4 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-muted">Driver</dt><dd className="mt-1 font-semibold">{report.driverName || "—"}</dd>{report.plate ? <dd className="text-xs text-muted">{report.plate}</dd> : null}</div>
            <div><dt className="text-xs text-muted">Reported by</dt><dd className="mt-1 font-semibold">{report.reporterFirstName}</dd></div>
            <div><dt className="text-xs text-muted">Trip code</dt><dd className="mt-1 font-semibold">{report.tripCode || "—"}</dd></div>
          </dl>
          <section>
            <h3 className="text-sm font-bold">Report details</h3>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">{report.text || "No description provided."}</p>
          </section>
          <section>
            <h3 className="text-sm font-bold">Photos{report.photoUrls.length ? ` (${report.photoUrls.length})` : ""}</h3>
            {report.photoUrls.length === 0 ? <p className="mt-2 text-sm text-muted">No photos attached.</p> : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {report.photoUrls.map((url, index) => (
                  <li key={url}>
                    <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-slate-50 hover:border-primary">
                      {/* eslint-disable-next-line @next/next/no-img-element -- attachment URLs are issued by the configured Convex deployment */}
                      <img src={url} alt={`Report attachment ${index + 1}`} loading="lazy" className="aspect-[4/3] w-full object-contain" />
                      <span className="flex items-center justify-between gap-2 bg-white px-3 py-2 text-xs font-semibold text-primary">Open photo {index + 1}<ExternalLink size={14} aria-hidden="true" /></span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {report.status === "resolved" ? (
            <section>
              <h3 className="text-sm font-bold">Reply to the tourist</h3>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">{report.reply ?? "Closed without a reply."}</p>
              {report.confirmed ? <p className="mt-2 text-sm font-semibold">Complaint confirmed.</p> : null}
            </section>
          ) : (
            <>
            <label className="flex items-start gap-2 text-sm font-semibold">
              <Checkbox className="mt-1" checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)} />
              <span>The complaint is true<span className="block text-xs font-normal text-muted">Counted as a confirmed complaint in the Weekly Report. The tourist does not see this.</span></span>
            </label>
            <label className="block text-sm font-bold">Reply to the tourist (optional)
              <Textarea className="mt-1 min-h-20 py-2" maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)}
                placeholder="What Kadao did, for example: the driver has your item and will bring it to your hotel at 6 PM." />
              <span className="mt-1 block text-xs font-normal text-muted">The tourist sees this on the booking and gets a notification.</span>
            </label>
            </>
          )}
        </div>

        <footer className="space-y-3 border-t border-line bg-white px-5 py-4 sm:px-6">
          {error ? <Alert>{error}</Alert> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Driver status: <span className="font-semibold capitalize text-ink">{report.driverStatus ?? "Unknown"}</span></p>
            {report.status === "open" ? (
              <div className="flex flex-wrap gap-2">
                {canSuspend || canReinstate ? (
                  <Button type="button" disabled={pending} variant={canSuspend ? "outline" : "soft"} onClick={() => void run(() => setStatus({ driverId: report.driverId, status: canSuspend ? "suspended" : "approved" }))}>
                    {canSuspend ? "Suspend driver" : "Reinstate driver"}
                  </Button>
                ) : null}
                <Button type="button" disabled={pending} onClick={() => void run(() => resolve({ reportId: report._id, confirmed, ...(reply.trim() ? { reply } : {}) }))}>{reply.trim() ? "Reply and resolve" : "Mark resolved"}</Button>
              </div>
            ) : null}
          </div>
        </footer>
      </div>
  );
}
