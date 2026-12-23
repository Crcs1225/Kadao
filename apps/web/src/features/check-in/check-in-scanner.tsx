"use client";

import { api } from "@kadao/backend/api";
import { checkInFromQr } from "@kadao/core";
import { useMutation } from "convex/react";
import { ScanLine } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { QrCameraFeed } from "@/components/qr-camera";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { errorText } from "@/lib/errors";

const STEP = {
  checked_in: { stay: "Checked in", food: "Customer arrived", tour: "Tour started" },
  completed: { stay: "Checked out", food: "Order served", tour: "Tour completed" },
} as const;

/**
 * The partner's check-in scanner (resorts, restaurants, guides): reads the tourist's check-in QR with the camera, and
 * each scan moves the booking to its next step (arrival, then the end). Only scans count as proof; no typed code.
 */
export function CheckInScanButton({ label = "Scan check-in QR", className }: { label?: string; className?: string }) {
  const scan = useMutation(api.checkIns.scan);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  function scanned(text: string) {
    setOpen(false);
    setBusy(true);
    scan({ text })
      .then((r) => {
        if (r.step === "waiting") toast(`${r.guest}: nothing to do yet`, { description: r.detail });
        else toast.success(`${STEP[r.step][r.kind]}: ${r.guest}`, { description: r.detail });
      })
      .catch((e: unknown) => toast.error(errorText(e)))
      .finally(() => setBusy(false));
  }

  return (
    <>
      <Button type="button" size="lg" disabled={busy} onClick={() => setOpen(true)} className={className}>
        <ScanLine size={18} aria-hidden /> {busy ? "Checking…" : label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-card p-4 sm:max-w-md sm:p-6">
          <DialogTitle className="text-lg font-bold">Scan the guest&apos;s check-in QR</DialogTitle>
          <DialogDescription className="text-sm text-muted">Ask the guest to open their booking and tap Show check-in QR.</DialogDescription>
          {open ? (
            <QrCameraFeed read={(text) => (checkInFromQr(text) ? text : null)} onRead={scanned}
              lookingLabel="Looking for the check-in QR…" wrongLabel="That is not a Kadao check-in QR." cameraProblem=". Use a phone or a browser that allows the camera." />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
