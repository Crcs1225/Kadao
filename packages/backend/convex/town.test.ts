import { describe, expect, it } from "vitest";

import type { Id } from "./_generated/dataModel";
import { inTown, requireInTown } from "./lib/town";

const here = { tenantId: "town-a" as Id<"tenants"> };
const there = { tenantId: "town-b" as Id<"tenants"> };

describe("records of another town", () => {
  it("look the same as no record", () => {
    expect(inTown({ ...here, name: "x" }, here)).toBe(true);
    expect(inTown(there, here)).toBe(false);
    expect(inTown(null, here)).toBe(false);
    expect(() => requireInTown(there, here, "resort_not_found")).toThrow(/resort_not_found/);
    expect(() => requireInTown(undefined, here, "resort_not_found")).toThrow(/resort_not_found/);
    expect(() => requireInTown(here, here, "resort_not_found")).not.toThrow();
  });
});
