const TERMINAL_QR_PREFIX = "kadao:terminal:";

export const terminalCheckInQr = (code: string) => TERMINAL_QR_PREFIX + code;

export function readTerminalCheckInQr(value: string): string | null {
  const code = value.trim().slice(TERMINAL_QR_PREFIX.length);
  return value.trim().startsWith(TERMINAL_QR_PREFIX) && /^[a-z0-9_-]{2,64}$/i.test(code) ? code : null;
}
