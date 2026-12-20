"use client";

import { api } from "@kadao/backend/api";
import { checkInQrText, type CheckInKind } from "@kadao/core";
import { useMutation, useQuery } from "convex/react";
import { CheckCircle2, QrCode as QrIcon } from "lucide-react";
import { useState } from "react";

import { QrCode } from "@/components/trip-qr";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { errorText } from "@/lib/errors";
import { manilaDateTime } from "@/lib/format";

const WHO: Record<CheckInKind, string> = { stay: "the front desk", food: "the restaurant", tour: "your guide" };
const ARRIVE: Record<CheckInKind, string> = { stay: "Scanned at check-in", food: "Scanned when you arrived", tour: "Scanned at the start" };
const FINISH: Record<CheckInKind, string> = { stay: "Scanned at check-out", food: "Scanned when you got your order", tour: "Scanned at the end" };

/**
 * The tourist's check-in QR for a stay, food order or guided tour (decided 2026-12-20). The partner scans it when the
 * tourist arrives; the scan is the only proof the tourist came. The QR is made the first time it is opened.
 */
export function CheckInPassButton({ kind, bookingId, className }: { kind: CheckInKind; bookingId: string; className?: string }) {
  const myPass = useMutation(api.checkIns.myPass);
  const [open, setOpen] = useState(false);
  const [pass, setPass] = useState<{ token: string; scannedAt: number | null; finishedAt: number | null } | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // Live while the QR is open, so each step ticks off the moment the partner scans.
  const live = useQuery(api.checkIns.passScans, open && pass ? { kind, bookingId } : "skip");
  const scannedAt = live?.scannedAt ?? pass?.scannedAt ?? null;
  const finishedAt = live?.finishedAt ?? pass?.finishedAt ?? null;

  function show() {
    setOpen(true);
    setError(null);
    myPass({ kind, bookingId }).then(setPass).catch((e: unknown) => setError(errorText(e)));
  }

  return (
    <>
      <Button type="button" size="lg" onClick={show} className={className}><QrIcon size={18} aria-hidden /> Show check-in QR</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-card p-5 text-center sm:max-w-sm sm:p-6">
          <DialogTitle className="text-lg font-bold">Your check-in QR</DialogTitle>
          <DialogDescription className="text-sm text-muted">Show this to {WHO[kind]} when you arrive and again at the end. Each scan confirms that step.</DialogDescription>
          {error ? <p className="rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-danger">{error}</p>
            : pass === undefined ? <p className="py-16 text-sm text-muted">Making your QR…</p>
            : pass === null ? <p className="rounded-2xl bg-cream p-4 text-sm text-ink">The QR appears once this booking is confirmed and paid.</p>
            : (
              <div className="grid justify-items-center gap-3">
                <div className="rounded-card border border-line bg-white p-3"><QrCode text={checkInQrText(kind, pass.token)} size={232} label="Check-in QR" /></div>
                <ol className="w-full space-y-1.5 text-left text-sm">
                  {[{ label: ARRIVE[kind], at: scannedAt }, { label: FINISH[kind], at: finishedAt }].map((s) => (
                    <li key={s.label} className="flex items-center gap-2">
                      <CheckCircle2 size={16} className={s.at !== null ? "text-success" : "text-faint"} aria-hidden />
                      <span className={s.at !== null ? "font-semibold text-ink" : "text-muted"}>{s.label}</span>
                      {s.at !== null ? <span className="ml-auto text-xs text-muted">{manilaDateTime(s.at)}</span> : null}
                    </li>
                  ))}
                </ol>
                <p className="text-xs text-muted">Turn your screen brightness up if the scan does not work.</p>
              </div>
            )}
        </DialogContent>
      </Dialog>
    </>
  );
}
