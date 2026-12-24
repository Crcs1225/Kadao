/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RETENTION_DAYS } from "@kadao/core";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(__dirname, "legal-pages.tsx"), "utf8");

describe("how long the legal pages say Kadao keeps things", () => {
  it("comes from RETENTION_DAYS, never typed by hand", () => {
    const typed = [...source.matchAll(/[^.;:]*\b\d+ (?:days?|weeks?|months?)\b[^.;:]*/g)].map((m) => m[0].trim());
    // A cookie-like id in the browser, not something Kadao stores (lead-tracking.ts).
    expect(typed.filter((text) => !text.includes("expire after 30 days"))).toEqual([]);
  });

  it("names every period people are promised", () => {
    // Counts without names, and spam, are not mentioned.
    const internal = ["trafficDays", "spamAccessRequests", "shareVisits"];
    const missing = Object.keys(RETENTION_DAYS).filter((key) => !internal.includes(key) && !source.includes(`RETENTION_DAYS.${key}}`));
    expect(missing).toEqual([]);
  });
});
