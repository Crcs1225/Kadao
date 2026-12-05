import { terminalCheckInQr } from "@kadao/core";
import { QrCode } from "lucide-react";
import { toQR } from "toqr";

export function TerminalCheckInQr({ code }: { code: string }) {
  const matrix = toQR(terminalCheckInQr(code));
  const width = Math.sqrt(matrix.length);
  const path = Array.from(matrix, (pixel, index) => pixel ? `M${index % width} ${Math.floor(index / width)}h1v1h-1z` : "").join("");
  return (
    <details className="mt-3 w-fit rounded-2xl border border-line bg-white px-4 py-2">
      <summary className="cursor-pointer text-sm font-bold text-primary"><QrCode size={16} className="mr-1 inline" aria-hidden /> Terminal check-in QR</summary>
      <div className="mt-2 text-center">
        <svg viewBox={`-4 -4 ${width + 8} ${width + 8}`} role="img" aria-label={`Check-in QR for terminal ${code}`} className="mx-auto size-48 bg-white" shapeRendering="crispEdges">
          <path d={path} fill="#000" />
        </svg>
        <p className="text-xs text-muted">Scan from the Kadao driver app or enter <b>{code}</b>.</p>
      </div>
    </details>
  );
}
