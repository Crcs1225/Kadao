import { expect, test } from "vitest";

import { readTerminalCheckInQr, terminalCheckInQr } from "./terminalQr";

test("reads the terminal code encoded by the dispatcher", () => {
  expect(readTerminalCheckInQr(terminalCheckInQr("BLN-T1"))).toBe("BLN-T1");
});

test("rejects unrelated QR codes and malformed terminal payloads", () => {
  expect(readTerminalCheckInQr("https://example.com/BLN-T1")).toBeNull();
  expect(readTerminalCheckInQr("kadao:terminal:")).toBeNull();
  expect(readTerminalCheckInQr("kadao:terminal:BLN/T1")).toBeNull();
});
