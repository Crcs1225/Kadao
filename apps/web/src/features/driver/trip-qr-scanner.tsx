"use client";

import { tripCodeFromQr } from "@kadao/core";
import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * Reads the passenger's trip QR with the browser camera and hands back the trip code. The camera runs only while the
 * dialog is open. The caller starts the trip with the code like a typed one; the server checks it.
 */
export function TripQrScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-card p-4 sm:max-w-md sm:p-6">
        <DialogTitle className="text-lg font-bold">Scan the trip QR</DialogTitle>
        <DialogDescription className="text-sm text-muted">Point the camera at the QR on the passenger&apos;s phone.</DialogDescription>
        {open ? <CameraFeed onCode={onCode} /> : null}
      </DialogContent>
    </Dialog>
  );
}

const SCAN_EVERY_MS = 150;
const MAX_SIDE = 640;

function CameraFeed({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notTrip, setNotTrip] = useState(false);
  const report = useRef(onCode);
  useEffect(() => { report.current = onCode; }, [onCode]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    let last = 0;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });

    const scan = (time: number) => {
      if (stopped) return;
      frame = requestAnimationFrame(scan);
      const v = video.current;
      if (!v || !context || v.readyState < v.HAVE_ENOUGH_DATA || time - last < SCAN_EVERY_MS) return;
      last = time;
      const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
      canvas.width = Math.round(v.videoWidth * scale);
      canvas.height = Math.round(v.videoHeight * scale);
      context.drawImage(v, 0, 0, canvas.width, canvas.height);
      const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
      if (!found) return;
      const code = tripCodeFromQr(found.data);
      if (!code) return setNotTrip(true);
      stopped = true;
      cancelAnimationFrame(frame);
      report.current(code);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setProblem("This browser cannot use the camera. Type the trip code instead.");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch {
        return setProblem("Allow the camera for this site to scan, or type the trip code instead.");
      }
      if (stopped || !video.current) return stream.getTracks().forEach((track) => track.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      frame = requestAnimationFrame(scan);
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  if (problem) return <p className="mt-4 rounded-2xl bg-danger-soft p-4 text-sm font-semibold text-danger">{problem}</p>;
  return (
    <div className="mt-4">
      <div className="relative overflow-hidden rounded-2xl bg-black">
        <video ref={video} className="aspect-square w-full object-cover" muted playsInline aria-label="Camera view" />
        <div aria-hidden className="pointer-events-none absolute inset-[18%] rounded-3xl border-4 border-white/90" />
      </div>
      <p className="mt-3 text-center text-sm font-semibold text-muted" aria-live="polite">
        {notTrip ? "That is not a Kadao trip QR." : "Looking for the trip QR…"}
      </p>
    </div>
  );
}
