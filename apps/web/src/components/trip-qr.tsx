import { tripQrText } from "@kadao/core";
import { toQR } from "toqr";

/** The passenger's trip code as a QR the driver scans to start the trip. */
export function TripQr({ code, size = 192 }: { code: string; size?: number }) {
  const modules = toQR(tripQrText(code));
  const n = Math.sqrt(modules.length);
  let path = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (modules[y * n + x]) path += `M${x + 4} ${y + 4}h1v1h-1z`;
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={`Trip QR for ${code}`} shapeRendering="crispEdges">
      <rect width={n + 8} height={n + 8} fill="#ffffff" />
      <path d={path} fill="#111827" />
    </svg>
  );
}
