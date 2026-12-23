"use client";

import { tripFromQr } from "@kadao/core";

import { QrCameraFeed } from "@/components/qr-camera";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * Reads the passenger's trip QR with the browser camera and hands back the trip code and its hidden secret. The camera
 * runs only while the dialog is open. The server checks both: the scan is the only way to start or end a ride.
 */
export function TripQrScanner({ open, onClose, onCode, title = "Scan the trip QR" }: { open: boolean; onClose: () => void; onCode: (scan: { code: string; secret: string | null }) => void; title?: string }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-card p-4 sm:max-w-md sm:p-6">
        <DialogTitle className="text-lg font-bold">{title}</DialogTitle>
        <DialogDescription className="text-sm text-muted">Point the camera at the QR on the passenger&apos;s phone.</DialogDescription>
        {open ? <QrCameraFeed read={tripFromQr} onRead={onCode} lookingLabel="Looking for the trip QR…" wrongLabel="That is not a Kadao trip QR." cameraProblem=". Allow the camera for this site, or use the Kadao app." /> : null}
      </DialogContent>
    </Dialog>
  );
}
