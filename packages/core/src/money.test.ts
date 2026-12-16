import { describe, expect, it } from "vitest";

import { formatPeso } from "./money";

describe("formatPeso", () => {
  it("shows whole pesos without decimals and other amounts with two", () => {
    expect(formatPeso(150_000)).toBe("₱1,500");
    expect(formatPeso(1_225_150)).toBe("₱12,251.50");
    expect(formatPeso(1_005)).toBe("₱10.05");
  });
  it("puts the minus sign before the peso sign", () => {
    expect(formatPeso(-306_200)).toBe("−₱3,062");
    expect(formatPeso(-1_005)).toBe("−₱10.05");
  });
});
