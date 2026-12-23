import { tripQrText } from "@kadao/core";
import { toQR } from "toqr";

/** Any text as a QR code (black on white, with a quiet zone), drawn as one SVG path. */
export function QrCode({ text, size = 192, label }: { text: string; size?: number; label: string }) {
  const modules = toQR(text);
  const n = Math.sqrt(modules.length);
  let path = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (modules[y * n + x]) path += `M${x + 4} ${y + 4}h1v1h-1z`;
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n + 8} height={n + 8} fill="#ffffff" />
      <path d={path} fill="#111827" />
    </svg>
  );
}

/** The passenger's trip QR (code and hidden secret) the driver scans to start and to end the ride. */
export function TripQr({ code, secret, size = 192 }: { code: string; secret: string | null; size?: number }) {
  return <QrCode text={tripQrText(code, secret)} size={size} label={`Trip QR for ${code}`} />;
}
