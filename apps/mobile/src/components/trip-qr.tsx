import { tripQrText } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { toQR } from 'toqr';

/** The square modules of a QR code as one SVG path, with a 4-module quiet zone around it. */
export function qrPath(text: string): { path: string; size: number } {
  const modules = toQR(text);
  const n = Math.sqrt(modules.length);
  let path = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (modules[y * n + x]) path += `M${x + 4} ${y + 4}h1v1h-1z`;
  }
  return { path, size: n + 8 };
}

/** The passenger's trip code as a QR the driver scans to start the trip. */
export function TripQr({ code, size = 168 }: { code: string; size?: number }) {
  const qr = useMemo(() => qrPath(tripQrText(code)), [code]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${qr.size} ${qr.size}`} accessibilityLabel={`Trip QR for ${code}`}>
      <Rect width={qr.size} height={qr.size} fill="#ffffff" />
      <Path d={qr.path} fill={colors.ink} />
    </Svg>
  );
}
