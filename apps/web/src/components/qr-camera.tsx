"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";

const SCAN_EVERY_MS = 150;
const MAX_SIDE = 640;

/**
 * The browser camera reading QR codes until one is accepted. `read` turns the QR text into a value, or null for a
 * QR that is not the kind wanted (then `wrongLabel` shows and scanning goes on). Stops the camera when it unmounts.
 */
export function QrCameraFeed<T>({ read, onRead, lookingLabel, wrongLabel, cameraProblem }: {
  read: (text: string) => T | null;
  onRead: (value: T) => void;
  lookingLabel: string;
  wrongLabel: string;
  /** Ends the camera-problem sentences ("This browser cannot use the camera…"), e.g. ", or type the trip code instead." */
  cameraProblem: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notTrip, setNotTrip] = useState(false);
  const report = useRef(onRead);
  const parse = useRef(read);
  const problemTail = useRef(cameraProblem);
  useEffect(() => { report.current = onRead; parse.current = read; }, [onRead, read]);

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
      const value = parse.current(found.data);
      if (value === null) return setNotTrip(true);
      stopped = true;
      cancelAnimationFrame(frame);
      report.current(value);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setProblem(`This browser cannot use the camera${problemTail.current}`);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch {
        return setProblem(`Allow the camera for this site to scan${problemTail.current}`);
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
        {notTrip ? wrongLabel : lookingLabel}
      </p>
    </div>
  );
}
