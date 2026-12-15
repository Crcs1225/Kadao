// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { feeStatus } from "./fees-panel";

const v = { version: 1, status: "approved" as const, effectiveFrom: "2026-12-14", note: null };

describe("what a fee version is doing now", () => {
  it("says published fees are not in use until the settings are", () => {
    expect(feeStatus(v, 1, false, "2026-12-16").label).toBe("Published, not in use yet");
    expect(feeStatus(v, 1, true, "2026-12-16").label).toBe("In use now");
  });
  it("tells drafts, later starts, replaced and withdrawn versions apart", () => {
    expect(feeStatus({ ...v, status: "pending" }, null, false, "2026-12-16").label).toBe("Draft, not published");
    expect(feeStatus({ ...v, effectiveFrom: "2026-12-20" }, null, true, "2026-12-16").label).toBe("Starts Dec 20, 2026");
    expect(feeStatus(v, 2, true, "2026-12-16").label).toBe("Replaced");
    expect(feeStatus({ ...v, status: "rejected", note: "Withdrawn by Kadao" }, null, true, "2026-12-16").label).toBe("Withdrawn");
  });
});
